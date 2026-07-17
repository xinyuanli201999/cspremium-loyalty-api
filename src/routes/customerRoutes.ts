import { Router } from "express";
import * as customerController from "../controllers/customerController";
import { requireAuth } from "../middleware/auth";
import { validateBody, validateQuery } from "../middleware/validate";
import {
  registerCustomerSchema,
  searchCustomerSchema,
  updateCustomerSchema,
  listCustomersQuerySchema,
} from "../validators";

const router = Router();

// Public routes — no login required
router.post("/register", validateBody(registerCustomerSchema), customerController.publicRegister);
router.post("/search", validateBody(searchCustomerSchema), customerController.publicSearch);
router.get("/card/:token", customerController.publicGetByToken);

// Admin routes
router.get("/", requireAuth, validateQuery(listCustomersQuerySchema), customerController.adminList);
router.get(
  "/export/csv",
  requireAuth,
  validateQuery(listCustomersQuerySchema),
  customerController.adminExportCsv
);
router.get("/:id", requireAuth, customerController.adminGetById);
router.post("/", requireAuth, validateBody(registerCustomerSchema), customerController.adminCreate);
router.put("/:id", requireAuth, validateBody(updateCustomerSchema), customerController.adminUpdate);
router.patch("/:id/deactivate", requireAuth, customerController.adminDeactivate);
router.patch("/:id/reactivate", requireAuth, customerController.adminReactivate);
router.patch("/:id/regenerate-qr-token", requireAuth, customerController.adminRegenerateQrToken);
router.delete("/:id", requireAuth, customerController.adminDelete);

export default router;
