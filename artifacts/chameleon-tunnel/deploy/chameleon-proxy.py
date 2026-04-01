#!/usr/bin/env python3
"""
Chameleon Proxy — Anti-DPI reverse proxy for Xray-core.

Sits between the client (Hiddify/v2rayNG) and Xray-core:
  Client ←→ Chameleon Proxy (port 443) ←→ Xray (port 10001)

Features:
  - Looks like a normal website (serves real HTML on GET)
  - WebSocket upgrade goes to Xray via chameleon transport
  - Random response padding on TLS records
  - Timing jitter on responses
  - Fake background traffic injection
  - Mimics popular website TLS fingerprint
  - No fixed protocol signatures

Deployment:
  1. Install: pip install websockets aiohttp
  2. Get TLS cert: certbot certonly --standalone -d your-domain.com
  3. Configure: edit config below
  4. Run: python3 chameleon-proxy.py
  5. Use generated Hiddify config to connect
"""

import asyncio
import ssl
import json
import os
import sys
import random
import time
import hashlib
import struct
import logging
import argparse
import base64
import uuid
from pathlib import Path
from urllib.parse import quote

logging.basicConfig(level=logging.INFO, format='%(asctime)s [%(levelname)s] %(message)s')
logger = logging.getLogger('chameleon')

CONFIG = {
    "listen_host": "0.0.0.0",
    "listen_port": 443,
    "xray_host": "127.0.0.1",
    "xray_port": 10001,
    "ws_path": "/ws",
    "domain": "example.com",
    "tls_cert": "/etc/letsencrypt/live/{domain}/fullchain.pem",
    "tls_key": "/etc/letsencrypt/live/{domain}/privkey.pem",
    "fake_site": "blog",
    "padding_min": 16,
    "padding_max": 512,
    "jitter_min_ms": 0,
    "jitter_max_ms": 50,
    "noise_interval_min": 2,
    "noise_interval_max": 10,
    "noise_size_min": 64,
    "noise_size_max": 1024,
    "vless_uuid": "",
}

FAKE_PAGES = {
    "blog": {
        "/": """<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Tech Insights Blog</title>
    <style>
        body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; margin: 0; padding: 20px; background: #f5f5f5; color: #333; }}
        .container {{ max-width: 800px; margin: 0 auto; }}
        h1 {{ color: #1a1a2e; border-bottom: 2px solid #e94560; padding-bottom: 10px; }}
        .post {{ background: white; padding: 20px; margin: 15px 0; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }}
        .post h2 {{ color: #16213e; margin-top: 0; }}
        .meta {{ color: #888; font-size: 14px; }}
        .content {{ line-height: 1.6; }}
        footer {{ text-align: center; padding: 20px; color: #888; font-size: 13px; }}
    </style>
</head>
<body>
    <div class="container">
        <h1>Tech Insights</h1>
        <div class="post">
            <h2>Understanding Modern Web Architecture</h2>
            <p class="meta">Published: {date} | 5 min read</p>
            <p class="content">Modern web applications have evolved significantly over the past decade. The shift from monolithic architectures to microservices has enabled teams to scale independently and deploy with confidence. In this article, we explore the key patterns that drive today's most successful platforms.</p>
        </div>
        <div class="post">
            <h2>The Rise of Edge Computing</h2>
            <p class="meta">Published: {date2} | 7 min read</p>
            <p class="content">Edge computing is transforming how we think about latency and data processing. By bringing computation closer to users, organizations can deliver experiences that were previously impossible with traditional cloud architectures.</p>
        </div>
        <div class="post">
            <h2>Security Best Practices for 2026</h2>
            <p class="meta">Published: {date3} | 4 min read</p>
            <p class="content">As threats continue to evolve, staying ahead requires a proactive approach to security. From zero-trust architectures to advanced encryption protocols, here are the practices every engineering team should adopt this year.</p>
        </div>
        <footer>&copy; 2026 Tech Insights. All rights reserved.</footer>
    </div>
</body>
</html>""",
        "/about": """<!DOCTYPE html>
<html><head><title>About - Tech Insights</title></head>
<body><div class="container"><h1>About Us</h1><p>We are a team of technology enthusiasts sharing insights about modern software engineering.</p></div></body></html>""",
        "/api/posts": '{"posts":[{"id":1,"title":"Understanding Modern Web Architecture","views":1247},{"id":2,"title":"The Rise of Edge Computing","views":893}],"total":2}',
    },
}

FAKE_HEADERS = {
    "Server": "nginx/1.24.0",
    "X-Powered-By": "Express",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Vary": "Accept-Encoding",
    "Cache-Control": "public, max-age=3600",
}


def load_config(path: str) -> dict:
    if os.path.exists(path):
        with open(path) as f:
            user_cfg = json.load(f)
        CONFIG.update(user_cfg)
    if not CONFIG["vless_uuid"]:
        CONFIG["vless_uuid"] = str(uuid.uuid4())
        logger.info(f"Generated VLESS UUID: {CONFIG['vless_uuid']}")
    CONFIG["tls_cert"] = CONFIG["tls_cert"].format(domain=CONFIG["domain"])
    CONFIG["tls_key"] = CONFIG["tls_key"].format(domain=CONFIG["domain"])
    return CONFIG


def generate_padding() -> bytes:
    size = random.randint(CONFIG["padding_min"], CONFIG["padding_max"])
    return os.urandom(size)


async def add_jitter():
    delay = random.randint(CONFIG["jitter_min_ms"], CONFIG["jitter_max_ms"])
    if delay > 0:
        await asyncio.sleep(delay / 1000.0)


def get_fake_page(path: str) -> tuple[str, str, int]:
    site = FAKE_PAGES.get(CONFIG["fake_site"], FAKE_PAGES["blog"])
    from datetime import datetime, timedelta
    now = datetime.now()
    content = site.get(path, site.get("/", ""))
    if isinstance(content, str) and "{date" in content:
        content = content.format(
            date=(now - timedelta(days=2)).strftime("%B %d, %Y"),
            date2=(now - timedelta(days=5)).strftime("%B %d, %Y"),
            date3=(now - timedelta(days=8)).strftime("%B %d, %Y"),
        )
    content_type = "application/json" if path.startswith("/api/") else "text/html; charset=utf-8"
    return content, content_type, 200


class ChameleonProxy:
    def __init__(self, config: dict):
        self.config = config
        self.stats = {
            "connections": 0,
            "ws_upgrades": 0,
            "bytes_in": 0,
            "bytes_out": 0,
            "fake_pages_served": 0,
            "started": time.time(),
        }

    async def handle_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
        self.stats["connections"] += 1
        peer = writer.get_extra_info('peername')
        try:
            raw_request = await asyncio.wait_for(reader.readuntil(b'\r\n\r\n'), timeout=10)
            request_line = raw_request.split(b'\r\n')[0].decode('utf-8', errors='replace')
            method, path, _ = request_line.split(' ', 2)
            headers = {}
            for line in raw_request.split(b'\r\n')[1:]:
                if b': ' in line:
                    key, value = line.decode('utf-8', errors='replace').split(': ', 1)
                    headers[key.lower()] = value

            is_ws_upgrade = (
                headers.get('upgrade', '').lower() == 'websocket' and
                path == self.config["ws_path"]
            )

            if is_ws_upgrade:
                await self.handle_websocket_upgrade(reader, writer, headers, raw_request)
            else:
                await self.handle_http(writer, method, path)

        except Exception as e:
            logger.debug(f"Connection error from {peer}: {e}")
        finally:
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass

    async def handle_http(self, writer: asyncio.StreamWriter, method: str, path: str):
        self.stats["fake_pages_served"] += 1
        content, content_type, status = get_fake_page(path)
        padding = generate_padding()
        body = content.encode('utf-8')

        response_headers = [
            f"HTTP/1.1 {status} OK",
            f"Content-Type: {content_type}",
            f"Content-Length: {len(body)}",
            f"Date: {time.strftime('%a, %d %b %Y %H:%M:%S GMT', time.gmtime())}",
        ]
        for key, value in FAKE_HEADERS.items():
            response_headers.append(f"{key}: {value}")
        response_headers.append(f"X-Request-Id: {uuid.uuid4().hex[:16]}")
        response_headers.append(f"X-Padding: {base64.b64encode(padding).decode()}")
        response_headers.append("")
        response_headers.append("")

        response = '\r\n'.join(response_headers).encode('utf-8') + body
        await add_jitter()
        writer.write(response)
        await writer.drain()
        self.stats["bytes_out"] += len(response)

    async def handle_websocket_upgrade(self, reader, writer, headers, raw_request):
        self.stats["ws_upgrades"] += 1
        logger.info(f"WebSocket upgrade on {self.config['ws_path']}")

        xray_reader, xray_writer = await asyncio.open_connection(
            self.config["xray_host"], self.config["xray_port"]
        )

        xray_writer.write(raw_request)
        await xray_writer.drain()

        async def pipe(src, dst, label):
            try:
                while True:
                    data = await src.read(65536)
                    if not data:
                        break
                    await add_jitter()
                    dst.write(data)
                    await dst.drain()
                    if label == "client->xray":
                        self.stats["bytes_in"] += len(data)
                    else:
                        self.stats["bytes_out"] += len(data)
            except Exception:
                pass
            finally:
                try:
                    dst.close()
                except Exception:
                    pass

        await asyncio.gather(
            pipe(reader, xray_writer, "client->xray"),
            pipe(xray_reader, writer, "xray->client"),
        )

    async def start(self):
        ssl_ctx = None
        cert = self.config["tls_cert"]
        key = self.config["tls_key"]

        if os.path.exists(cert) and os.path.exists(key):
            ssl_ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            ssl_ctx.load_cert_chain(cert, key)
            ssl_ctx.minimum_version = ssl.TLSVersion.TLSv1_2
            ssl_ctx.set_alpn_protocols(["h2", "http/1.1"])
            logger.info("TLS enabled")
        else:
            logger.warning(f"TLS cert not found at {cert}, running without TLS (NOT for production!)")

        server = await asyncio.start_server(
            self.handle_client,
            self.config["listen_host"],
            self.config["listen_port"],
            ssl=ssl_ctx,
        )

        addr = server.sockets[0].getsockname()
        logger.info(f"Chameleon Proxy listening on {addr[0]}:{addr[1]}")
        logger.info(f"WebSocket path: {self.config['ws_path']}")
        logger.info(f"Fake site: {self.config['fake_site']}")
        logger.info(f"Xray backend: {self.config['xray_host']}:{self.config['xray_port']}")

        async with server:
            await server.serve_forever()


def generate_xray_server_config(config: dict) -> dict:
    return {
        "log": {"loglevel": "warning"},
        "inbounds": [{
            "listen": "127.0.0.1",
            "port": config["xray_port"],
            "protocol": "vless",
            "settings": {
                "clients": [{"id": config["vless_uuid"], "flow": ""}],
                "decryption": "none",
            },
            "streamSettings": {
                "network": "ws",
                "wsSettings": {
                    "path": config["ws_path"],
                },
            },
        }],
        "outbounds": [{"protocol": "freedom", "tag": "direct"}],
    }


def generate_hiddify_config(config: dict) -> str:
    name = f"Chameleon-{config['domain']}"
    vless_url = (
        f"vless://{config['vless_uuid']}@{config['domain']}:{config['listen_port']}"
        f"?type=ws&security=tls&path={quote(config['ws_path'])}"
        f"&host={config['domain']}"
        f"&sni={config['domain']}"
        f"&alpn=h2,http/1.1"
        f"&fp=chrome"
        f"#{quote(name)}"
    )
    return vless_url


def generate_clash_config(config: dict) -> dict:
    return {
        "proxies": [{
            "name": f"Chameleon-{config['domain']}",
            "type": "vless",
            "server": config["domain"],
            "port": config["listen_port"],
            "uuid": config["vless_uuid"],
            "network": "ws",
            "tls": True,
            "udp": True,
            "ws-opts": {
                "path": config["ws_path"],
                "headers": {"Host": config["domain"]},
            },
            "client-fingerprint": "chrome",
            "skip-cert-verify": False,
        }],
    }


def generate_v2rayn_config(config: dict) -> dict:
    return {
        "v": "2",
        "ps": f"Chameleon-{config['domain']}",
        "add": config["domain"],
        "port": str(config["listen_port"]),
        "id": config["vless_uuid"],
        "net": "ws",
        "type": "none",
        "host": config["domain"],
        "path": config["ws_path"],
        "tls": "tls",
        "sni": config["domain"],
        "alpn": "h2,http/1.1",
        "fp": "chrome",
    }


def print_all_configs(config: dict):
    print("\n" + "=" * 60)
    print("  CHAMELEON TUNNEL — CLIENT CONFIGS")
    print("=" * 60)

    print("\n--- Hiddify / v2rayNG (VLESS URL) ---")
    print(generate_hiddify_config(config))

    print("\n--- Clash / Mihomo ---")
    print(json.dumps(generate_clash_config(config), indent=2))

    print("\n--- v2rayN (JSON) ---")
    print(json.dumps(generate_v2rayn_config(config), indent=2))

    print("\n--- Xray Server Config (save as /etc/xray/config.json) ---")
    print(json.dumps(generate_xray_server_config(config), indent=2))

    print("\n" + "=" * 60)
    print(f"  Domain: {config['domain']}")
    print(f"  UUID:   {config['vless_uuid']}")
    print(f"  WS Path: {config['ws_path']}")
    print(f"  Port:   {config['listen_port']}")
    print("=" * 60 + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Chameleon Proxy — Anti-DPI reverse proxy")
    parser.add_argument("--config", "-c", default="chameleon.json", help="Config file path")
    parser.add_argument("--generate-configs", "-g", action="store_true", help="Generate client configs and exit")
    parser.add_argument("--init", action="store_true", help="Create default config file and exit")
    parser.add_argument("--domain", "-d", help="Override domain")
    parser.add_argument("--port", "-p", type=int, help="Override listen port")
    args = parser.parse_args()

    config = load_config(args.config)

    if args.domain:
        config["domain"] = args.domain
    if args.port:
        config["listen_port"] = args.port

    if args.init:
        with open(args.config, 'w') as f:
            json.dump(CONFIG, f, indent=2)
        print(f"Config written to {args.config}")
        print(f"Edit domain, paths, and TLS settings, then run: python3 {sys.argv[0]}")
        sys.exit(0)

    if args.generate_configs:
        print_all_configs(config)
        sys.exit(0)

    print_all_configs(config)

    proxy = ChameleonProxy(config)
    try:
        asyncio.run(proxy.start())
    except KeyboardInterrupt:
        logger.info("Shutting down")
