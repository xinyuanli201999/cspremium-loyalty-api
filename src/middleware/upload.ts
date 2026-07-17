import multer from "multer";
import { ValidationError } from "../utils/errors";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export const uploadRewardImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_TYPES.has(file.mimetype)) {
      cb(new ValidationError("Only JPEG, PNG, WEBP, or GIF images are allowed."));
      return;
    }
    cb(null, true);
  },
});
