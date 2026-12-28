import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { MembersModule } from "../members/members.module.js";
import { PhotosModule } from "../photos/photos.module.js";

import { ExitFeedbackController } from "./exit-feedback.controller.js";
import { ExitFeedbackService } from "./exit-feedback.service.js";
import { ExportController } from "./export.controller.js";
import { ExportService } from "./export.service.js";

/**
 * Data rights (M5, TODO P3-4): GDPR export + account erasure + the
 * optional anonymous exit feedback of the erasure moment. Imports
 * PhotosModule for the storage driver (the export embeds the photo bytes;
 * erasure removes the artifacts) and MembersModule for the SAME privacy
 * floor the introductions/conversations use (one floor, no drift).
 */
@Module({
  imports: [AuthModule, PhotosModule, MembersModule],
  controllers: [ExportController, ExitFeedbackController],
  providers: [ExportService, ExitFeedbackService],
})
export class ExportModule {}
