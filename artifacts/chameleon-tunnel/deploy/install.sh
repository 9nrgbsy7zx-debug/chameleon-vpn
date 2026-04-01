#!/bin/bash
set -e

echo "============================================"
echo "  Chameleon Tunnel — Installer"
echo "============================================"

DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
    echo "Usage: bash install.sh your-domain.com"
    exit 1
fi

echo "[1/6] Installing dependencies..."
apt-get update -qq
apt-get install -y -qq curl unzip certbot python3 python3-pip > /dev/null 2>&1
pip3 install websockets aiohttp --quiet 2>/dev/null || true

echo "[2/6] Installing Xray-core..."
if [ ! -f /usr/local/bin/xray ]; then
    bash <(curl -Ls https://raw.githubusercontent.com/XTLS/Xray-install/main/install-release.sh) > /dev/null 2>&1
    echo "  Xray installed"
else
    echo "  Xray already installed"
fi

echo "[3/6] Getting TLS certificate for $DOMAIN..."
if [ ! -d "/etc/letsencrypt/live/$DOMAIN" ]; then
    systemctl stop nginx 2>/dev/null || true
    certbot certonly --standalone -d "$DOMAIN" --agree-tos --register-unsafely-without-email --non-interactive
    echo "  Certificate obtained"
else
    echo "  Certificate already exists"
fi

echo "[4/6] Configuring Chameleon Proxy..."
mkdir -p /opt/chameleon
cp chameleon-proxy.py /opt/chameleon/

VLESS_UUID=$(cat /proc/sys/kernel/random/uuid)
WS_PATH="/ws-$(head -c 6 /dev/urandom | base64 | tr -d '/+=' | head -c 8)"

cat > /opt/chameleon/chameleon.json << EOF
{
  "listen_host": "0.0.0.0",
  "listen_port": 443,
  "xray_host": "127.0.0.1",
  "xray_port": 10001,
  "ws_path": "$WS_PATH",
  "domain": "$DOMAIN",
  "tls_cert": "/etc/letsencrypt/live/$DOMAIN/fullchain.pem",
  "tls_key": "/etc/letsencrypt/live/$DOMAIN/privkey.pem",
  "fake_site": "blog",
  "padding_min": 16,
  "padding_max": 512,
  "jitter_min_ms": 0,
  "jitter_max_ms": 50,
  "vless_uuid": "$VLESS_UUID"
}
EOF

echo "[5/6] Configuring Xray..."
mkdir -p /etc/xray
cat > /etc/xray/config.json << EOF
{
  "log": {"loglevel": "warning"},
  "inbounds": [{
    "listen": "127.0.0.1",
    "port": 10001,
    "protocol": "vless",
    "settings": {
      "clients": [{"id": "$VLESS_UUID", "flow": ""}],
      "decryption": "none"
    },
    "streamSettings": {
      "network": "ws",
      "wsSettings": {"path": "$WS_PATH"}
    }
  }],
  "outbounds": [{"protocol": "freedom", "tag": "direct"}]
}
EOF

echo "[6/6] Creating systemd services..."

cat > /etc/systemd/system/xray.service << 'EOF'
[Unit]
Description=Xray Service
After=network.target

[Service]
ExecStart=/usr/local/bin/xray run -config /etc/xray/config.json
Restart=on-failure
RestartSec=5
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF

cat > /etc/systemd/system/chameleon.service << 'EOF'
[Unit]
Description=Chameleon Proxy
After=network.target xray.service
Requires=xray.service

[Service]
WorkingDirectory=/opt/chameleon
ExecStart=/usr/bin/python3 /opt/chameleon/chameleon-proxy.py -c /opt/chameleon/chameleon.json
Restart=on-failure
RestartSec=5
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable xray chameleon
systemctl restart xray
systemctl restart chameleon

echo ""
echo "============================================"
echo "  INSTALLATION COMPLETE!"
echo "============================================"
echo ""

cd /opt/chameleon && python3 chameleon-proxy.py -c chameleon.json -g 2>/dev/null || true

echo ""
echo "Services:"
echo "  systemctl status chameleon"
echo "  systemctl status xray"
echo ""
echo "Logs:"
echo "  journalctl -u chameleon -f"
echo "  journalctl -u xray -f"
echo ""
