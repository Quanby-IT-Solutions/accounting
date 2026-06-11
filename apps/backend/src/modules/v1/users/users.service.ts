import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { randomBytes, randomUUID } from "node:crypto"
import { and, desc, eq } from "drizzle-orm"

import { getAuth } from "@repo/auth"
import { createDBClient } from "@repo/db/client"
import { accounts, passwordHistory, userEsigns, users, verifications } from "@repo/db/schema"

import { SecurityEventsService } from "../security-events/security-events.service"
import { CreateUserDto, UpdateUserDto } from "./dto"
import { EmailService } from "./email.service"

const PASSWORD_HISTORY_LIMIT = 5
const PASSWORD_EXPIRY_DAYS = 60
const COMMON_PASSWORDS = new Set([
	"11111111",
	"12345678",
	"123456789",
	"1234567890",
	"aaaaaaaa",
	"admin123",
	"asdfgh",
	"letmein",
	"password",
	"password123",
	"qwerty",
	"qwerty123",
	"welcome123",
])

type PasswordResetOptions = {
	currentPassword?: string
	initiatedBy?: string
	forceChangeOnNextLogin?: boolean
	clearMustChangePassword?: boolean
	reason?: string
}

@Injectable()
export class UsersService {
	private readonly db = createDBClient()

	constructor(
		private readonly emailService: EmailService,
		private readonly securityEventsService: SecurityEventsService
	) {}

	private async hashPassword(password: string): Promise<string> {
		const authContext = await getAuth().$context
		return authContext.password.hash(password)
	}

	private createPasswordExpiryDate(baseDate = new Date()) {
		return new Date(baseDate.getTime() + PASSWORD_EXPIRY_DAYS * 24 * 60 * 60 * 1000)
	}

	private buildUserSecurityDetails(user: {
		id: string
		name: string
		email: string
		role: string
	}) {
		return {
			userId: user.id,
			userName: user.name,
			email: user.email,
			role: user.role,
		}
	}

	private extractPasswordPolicyViolations(
		password: string,
		user?: { email?: string; name?: string }
	) {
		const violations: string[] = []
		const normalized = password.trim().toLowerCase()

		if (password.length < 8) violations.push("Password must be at least 8 characters long")
		if (!/[A-Z]/.test(password))
			violations.push("Password must include at least one uppercase letter")
		if (!/[a-z]/.test(password))
			violations.push("Password must include at least one lowercase letter")
		if (!/[0-9]/.test(password)) violations.push("Password must include at least one number")
		if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
			violations.push("Password must include at least one special character")
		}
		if (COMMON_PASSWORDS.has(normalized)) {
			violations.push("Password is too common and easy to guess")
		}
		if (/^(.)\1+$/.test(password)) {
			violations.push("Password cannot be a repeated single character pattern")
		}
		if (/012345|123456|234567|345678|456789|567890|abcdef|qwerty/i.test(password)) {
			violations.push("Password cannot use common sequential patterns")
		}

		const emailLocalPart = user?.email?.split("@")[0]?.trim().toLowerCase()
		if (emailLocalPart && emailLocalPart.length >= 4 && normalized.includes(emailLocalPart)) {
			violations.push("Password cannot contain your email address")
		}

		const nameTokens = (user?.name ?? "")
			.toLowerCase()
			.split(/\s+/)
			.filter(token => token.length >= 4)
		if (nameTokens.some(token => normalized.includes(token))) {
			violations.push("Password cannot contain your name")
		}

		return violations
	}

	private async assertPasswordPolicy(password: string, user?: { email?: string; name?: string }) {
		const violations = this.extractPasswordPolicyViolations(password, user)
		if (violations.length > 0) {
			throw new BadRequestException(violations.join("; "))
		}
	}

	private async getCredentialAccount(userId: string) {
		const [account] = await this.db
			.select()
			.from(accounts)
			.where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")))
			.limit(1)
		return account ?? null
	}

	private async getRecentPasswordHashes(userId: string, currentPasswordHash?: string | null) {
		const historyRows = await this.db
			.select({ passwordHash: passwordHistory.passwordHash })
			.from(passwordHistory)
			.where(eq(passwordHistory.userId, userId))
			.orderBy(desc(passwordHistory.createdAt))
			.limit(PASSWORD_HISTORY_LIMIT)

		const hashes = historyRows.map(row => row.passwordHash)
		if (currentPasswordHash && !hashes.includes(currentPasswordHash)) {
			hashes.unshift(currentPasswordHash)
		}
		return hashes.slice(0, PASSWORD_HISTORY_LIMIT)
	}

	private async ensurePasswordNotReused(
		userId: string,
		password: string,
		currentPasswordHash?: string | null
	) {
		const authContext = await getAuth().$context
		const recentHashes = await this.getRecentPasswordHashes(userId, currentPasswordHash)

		for (const previousHash of recentHashes) {
			const matches = await authContext.password.verify({
				hash: previousHash,
				password,
			})
			if (matches) {
				throw new BadRequestException("Password cannot match any of your last 5 passwords")
			}
		}
	}

	private async verifyCurrentPassword(userId: string, currentPassword: string) {
		const authContext = await getAuth().$context
		const credentialAccount = await this.getCredentialAccount(userId)

		if (!credentialAccount?.password) {
			throw new BadRequestException("Current password could not be verified")
		}

		const isValid = await authContext.password.verify({
			hash: credentialAccount.password,
			password: currentPassword,
		})

		if (!isValid) {
			throw new BadRequestException("Current password is incorrect")
		}

		return credentialAccount
	}

	/**
	 * Create a new user with hashed password
	 */
	async create(createUserDto: CreateUserDto) {
		const existingUsers = await this.db
			.select({ id: users.id })
			.from(users)
			.where(eq(users.email, createUserDto.email))
			.limit(1)

		if (existingUsers.length > 0) {
			throw new ConflictException("User with this email already exists")
		}

		await this.assertPasswordPolicy(createUserDto.password, {
			email: createUserDto.email,
			name: createUserDto.name,
		})

		const plainPassword = createUserDto.password
		const hashedPassword = await this.hashPassword(createUserDto.password)
		const userId = randomUUID()
		const passwordExpiresAt = this.createPasswordExpiryDate()

		const newUser = await this.db.transaction(async tx => {
			const [createdUser] = await tx
				.insert(users)
				.values({
					id: userId,
					email: createUserDto.email,
					name: createUserDto.name,
					fullname: createUserDto.fullname,
					username: createUserDto.username,
					position: createUserDto.position,
					userType: createUserDto.userType,
					officeId: createUserDto.officeId ?? null,
					image: createUserDto.image,
					firstname: createUserDto.firstname,
					lastname: createUserDto.lastname,
					role: createUserDto.role || "super_administrator",
					phoneNumber: createUserDto.phoneNumber,
					address: createUserDto.address,
					nationality: createUserDto.nationality,
					birthdate: createUserDto.birthdate,
					gender: createUserDto.gender,
					emailVerified: false,
					isSuspended: false,
					failedLoginCount: 0,
					lockedAt: null,
					lastLoginAt: null,
					dormantFlaggedAt: null,
					passwordExpiresAt,
					mustChangePassword: true,
					createdAt: new Date(),
					updatedAt: new Date(),
				})
				.returning()

			await tx.insert(accounts).values({
				accountId: userId,
				providerId: "credential",
				userId,
				password: hashedPassword,
			})

			await tx.insert(passwordHistory).values({
				userId,
				passwordHash: hashedPassword,
				createdAt: new Date(),
			})

			if (!createdUser) {
				throw new ConflictException("Failed to create user")
			}

			return createdUser
		})

		await this.emailService.sendWelcomeEmail(createUserDto.email, createUserDto.name, plainPassword)
		await this.securityEventsService.log("account_change", userId, null, null, {
			...this.buildUserSecurityDetails({
				id: userId,
				name: createUserDto.name,
				email: createUserDto.email,
				role: createUserDto.role || "super_administrator",
			}),
			action: "created",
			passwordExpiresAt: passwordExpiresAt.toISOString(),
		})

		return newUser
	}

	/**
	 * Get all users
	 */
	async findAll() {
		return this.db.select().from(users).orderBy(desc(users.createdAt))
	}

	/**
	 * Get a single user by ID
	 */
	async findOne(id: string) {
		const result = await this.db.select().from(users).where(eq(users.id, id)).limit(1)
		const user = result[0]

		if (!user) {
			throw new NotFoundException(`User with ID ${id} not found`)
		}

		return user
	}

	/**
	 * Get a user by email
	 */
	async findByEmail(email: string) {
		const result = await this.db.select().from(users).where(eq(users.email, email)).limit(1)
		const user = result[0]

		if (!user) {
			throw new NotFoundException(`User with email ${email} not found`)
		}

		return user
	}

	/**
	 * Update a user
	 */
	async update(id: string, updateUserDto: UpdateUserDto & { id?: string }) {
		const currentUser = await this.findOne(id)

		if (updateUserDto.email) {
			const existingUsers = await this.db
				.select()
				.from(users)
				.where(eq(users.email, updateUserDto.email))
				.limit(1)

			if (existingUsers.length > 0 && existingUsers[0]?.id !== id) {
				throw new ConflictException("User with this email already exists")
			}
		}

		const changes = { ...updateUserDto }
		delete changes.id
		const [updatedUser] = await this.db
			.update(users)
			.set({
				...changes,
				updatedAt: new Date(),
			})
			.where(eq(users.id, id))
			.returning()

		if (!updatedUser) {
			throw new NotFoundException(`User with ID ${id} not found`)
		}

		const detailsBase = this.buildUserSecurityDetails({
			id: updatedUser.id,
			name: updatedUser.name,
			email: updatedUser.email,
			role: updatedUser.role,
		})

		if (currentUser.role !== updatedUser.role) {
			await this.securityEventsService.log("role_changed", updatedUser.id, null, null, {
				...detailsBase,
				oldRole: currentUser.role,
				newRole: updatedUser.role,
			})
		}

		if (currentUser.isSuspended !== updatedUser.isSuspended) {
			await this.securityEventsService.log(
				updatedUser.isSuspended ? "account_deactivated" : "account_change",
				updatedUser.id,
				null,
				null,
				{
					...detailsBase,
					action: updatedUser.isSuspended ? "deactivated" : "reactivated",
				}
			)
		}

		if (!currentUser.lockedAt && updatedUser.lockedAt) {
			await this.securityEventsService.log("account_locked", updatedUser.id, null, null, {
				...detailsBase,
				reason: "Locked from user management",
			})
		} else if (currentUser.lockedAt && !updatedUser.lockedAt) {
			await this.securityEventsService.log("account_change", updatedUser.id, null, null, {
				...detailsBase,
				action: "unlocked",
			})
		}

		const changedFields = Object.keys(changes).filter(
			key => !["role", "isSuspended", "lockedAt"].includes(key)
		)
		if (changedFields.length > 0) {
			await this.securityEventsService.log("account_change", updatedUser.id, null, null, {
				...detailsBase,
				action: "updated",
				changedFields,
			})
		}

		return updatedUser
	}

	/**
	 * Delete a user
	 */
	async remove(id: string) {
		const user = await this.findOne(id)

		await this.securityEventsService.log("account_deleted", user.id, null, null, {
			...this.buildUserSecurityDetails(user),
			action: "deleted",
		})

		await this.db.delete(users).where(eq(users.id, id))

		return {
			message: "User deleted successfully",
			id,
		}
	}

	/**
	 * Get users by role
	 */
	async findByRole(role: string) {
		return this.db
			.select()
			.from(users)
			.where(eq(users.role, role as (typeof users.$inferSelect)["role"]))
			.orderBy(desc(users.createdAt))
	}

	/**
	 * Reset or change a user's password
	 */
	async resetPassword(id: string, newPassword: string, options: PasswordResetOptions = {}) {
		const user = await this.findOne(id)
		const authContext = await getAuth().$context
		const initiatedBy = options.initiatedBy ?? "System Administrator"
		const action = options.reason ?? (options.currentPassword ? "self-service" : "admin-reset")

		try {
			const credentialAccount = options.currentPassword
				? await this.verifyCurrentPassword(id, options.currentPassword)
				: await this.getCredentialAccount(id)

			await this.assertPasswordPolicy(newPassword, {
				email: user.email,
				name: user.name,
			})
			await this.ensurePasswordNotReused(id, newPassword, credentialAccount?.password)

			const hashedPassword = await authContext.password.hash(newPassword)
			const shouldForceChangeOnNextLogin =
				options.forceChangeOnNextLogin ??
				(!options.currentPassword && !options.clearMustChangePassword)
			const shouldClearMustChangePassword = options.clearMustChangePassword ?? false
			const passwordExpiresAt = this.createPasswordExpiryDate()

			await this.db.transaction(async tx => {
				if (!credentialAccount) {
					await tx.insert(accounts).values({
						accountId: user.id,
						providerId: "credential",
						userId: user.id,
						password: hashedPassword,
					})
				} else {
					await authContext.internalAdapter.updatePassword(user.id, hashedPassword)
				}

				await tx.insert(passwordHistory).values({
					userId: user.id,
					passwordHash: hashedPassword,
					createdAt: new Date(),
				})

				await tx
					.update(users)
					.set({
						passwordExpiresAt,
						mustChangePassword: shouldClearMustChangePassword
							? false
							: shouldForceChangeOnNextLogin,
						failedLoginCount: 0,
						lockedAt: null,
						updatedAt: new Date(),
					})
					.where(eq(users.id, user.id))
			})

			await this.emailService.sendPasswordResetEmail(user.email, user.name, initiatedBy)
			await this.securityEventsService.log("password_change", user.id, null, null, {
				...this.buildUserSecurityDetails(user),
				initiatedBy,
				action,
				forceChangeOnNextLogin: shouldForceChangeOnNextLogin,
				passwordExpiresAt: passwordExpiresAt.toISOString(),
			})

			return {
				message: "Password reset successfully",
				id,
			}
		} catch (error) {
			try {
				await this.securityEventsService.log("password_change_failed", user.id, null, null, {
					...this.buildUserSecurityDetails(user),
					initiatedBy,
					action,
					failureReason: error instanceof Error ? error.message : "Unknown error",
				})
			} catch {
				// swallow logging error so the original error still propagates cleanly
			}
			throw error
		}
	}

	async requestForgotPassword(email: string) {
		const userResult = await this.db.select().from(users).where(eq(users.email, email)).limit(1)
		const user = userResult[0]
		if (!user) {
			throw new NotFoundException("Email is not registered")
		}

		const token = randomBytes(32).toString("hex")
		const identifier = `password-reset:${email.toLowerCase()}`
		const expiresAt = new Date(Date.now() + 1000 * 60 * 15)

		await this.db.delete(verifications).where(eq(verifications.identifier, identifier))
		await this.db.insert(verifications).values({
			identifier,
			value: token,
			expiresAt,
			createdAt: new Date(),
			updatedAt: new Date(),
		})

		const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3001"
		const resetUrl = `${frontendUrl}/reset-password?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`
		await this.emailService.sendForgotPasswordLinkEmail(user.email, user.name, resetUrl, expiresAt)

		return { message: "Password reset link sent to your email" }
	}

	async completeForgotPassword(email: string, token: string, newPassword: string) {
		const identifier = `password-reset:${email.toLowerCase()}`
		const verificationResult = await this.db
			.select()
			.from(verifications)
			.where(and(eq(verifications.identifier, identifier), eq(verifications.value, token)))
			.limit(1)
		const verification = verificationResult[0]

		if (!verification) {
			throw new BadRequestException("Invalid reset link")
		}

		if (verification.expiresAt < new Date()) {
			await this.db
				.delete(verifications)
				.where(and(eq(verifications.identifier, identifier), eq(verifications.value, token)))
			throw new BadRequestException("Reset link has expired")
		}

		const userResult = await this.db.select().from(users).where(eq(users.email, email)).limit(1)
		const user = userResult[0]
		if (!user) {
			throw new NotFoundException("User not found")
		}

		await this.resetPassword(user.id, newPassword, {
			initiatedBy: "Account Owner",
			clearMustChangePassword: true,
			reason: "forgot-password",
		})
		await this.db
			.delete(verifications)
			.where(and(eq(verifications.identifier, identifier), eq(verifications.value, token)))

		return { message: "Password has been reset successfully" }
	}

	async getEsign(userId: string) {
		await this.findOne(userId)

		const result = await this.db
			.select()
			.from(userEsigns)
			.where(eq(userEsigns.userId, userId))
			.limit(1)

		return {
			esign: result[0]?.esign ?? null,
		}
	}

	async setEsign(userId: string, esign: string | null) {
		await this.findOne(userId)

		if (!esign) {
			await this.db.delete(userEsigns).where(eq(userEsigns.userId, userId))
			return { esign: null }
		}

		const existing = await this.db
			.select({ id: userEsigns.id })
			.from(userEsigns)
			.where(eq(userEsigns.userId, userId))
			.limit(1)

		if (existing.length > 0) {
			await this.db
				.update(userEsigns)
				.set({
					esign,
					updatedAt: new Date(),
				})
				.where(eq(userEsigns.userId, userId))
		} else {
			await this.db.insert(userEsigns).values({
				userId,
				esign,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
		}

		return { esign }
	}
}
