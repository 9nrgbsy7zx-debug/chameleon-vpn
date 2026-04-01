import { Router, type IRouter } from "express";
import healthRouter from "./health";
import tunnelRouter from "./tunnel";

const router: IRouter = Router();

router.use(healthRouter);
router.use(tunnelRouter);

export default router;
