import { Module } from "@nestjs/common";

import { MemberDirectoryService } from "./member-directory.service.js";

/**
 * Shared member reads (M4 extraction): declarations + privacy-floor
 * candidate views. A leaf module — matching and conversations both depend
 * on it, and it depends on nothing but the global DB, so there is no
 * module cycle and exactly one privacy floor.
 */
@Module({
  providers: [MemberDirectoryService],
  exports: [MemberDirectoryService],
})
export class MembersModule {}
