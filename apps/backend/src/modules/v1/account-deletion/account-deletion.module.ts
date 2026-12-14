import { Module } from "@nestjs/common"

import { AccountDeletionController } from "@/modules/v1/account-deletion/account-deletion.controller"
import { AccountDeletionService } from "@/modules/v1/account-deletion/account-deletion.service"

import { UsersModule } from "../users/users.module"

@Module({
	imports: [UsersModule],
	controllers: [AccountDeletionController],
	providers: [AccountDeletionService],
})
export class AccountDeletionModule {}
