import { Injectable, BadRequestException, ConflictException, NotFoundException } from "@nestjs/common"
import { and, eq, desc } from "drizzle-orm"
import { randomBytes } from "crypto"

import { getAuth } from "@repo/auth"
import { createDBClient } from "@repo/db/client"
import { users, accounts, verifications, userEsigns } from "@repo/db/schema"

import { CreateUserDto, UpdateUserDto } from "./dto"
import { EmailService } from "./email.service"

@Injectable()
export class UsersService {
	private readonly db = createDBClient()

	constructor(private readonly emailService: EmailService) {}

	private async hashPassword(password: string): Promise<string> {
		const authContext = await getAuth().$context
		return authContext.password.hash(password)
	}

	/**
	 * Create a new user with hashed password
	 */
	async create(createUserDto: CreateUserDto) {
		// Check if user already exists
		const existingUsers = await this.db
			.select()
			.from(users)
			.where(eq(users.email, createUserDto.email))
			.limit(1)

		if (existingUsers.length > 0) {
			throw new ConflictException("User with this email already exists")
		}

		// Store the plain password temporarily for email
		const plainPassword = createUserDto.password

		// Hash password with Better Auth's hasher (scrypt by default)
		const hashedPassword = await this.hashPassword(createUserDto.password)

		// Generate a unique ID (better-auth format)
		const userId = crypto.randomUUID()

		// Create user
		const [newUser] = await this.db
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
				role: createUserDto.role || "department_user",
				phoneNumber: createUserDto.phoneNumber,
					address: createUserDto.address,
					nationality: createUserDto.nationality,
					birthdate: createUserDto.birthdate,
					gender: createUserDto.gender,
					emailVerified: false,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		// Store the hashed password in accounts table (better-auth pattern)
		// Note: composite primary key is (providerId, accountId)
		await this.db.insert(accounts).values({
			accountId: userId, // Better Auth convention for credential accounts
			providerId: "credential", // credential provider for email/password auth
			userId,
			password: hashedPassword,
		})

		// Send welcome email with plain password
		await this.emailService.sendWelcomeEmail(
			createUserDto.email,
			createUserDto.name,
			plainPassword
		)

		// Return user without password
		return {
			...newUser,
			password: undefined,
		}
	}

	/**
	 * Get all users
	 */
	async findAll() {
		return await this.db.select().from(users).orderBy(desc(users.createdAt))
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
	async update(id: string, updateUserDto: UpdateUserDto) {
		// Check if user exists
		await this.findOne(id)

		// If email is being updated, check for conflicts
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

		const [updatedUser] = await this.db
			.update(users)
			.set({
				...updateUserDto,
				updatedAt: new Date(),
			})
			.where(eq(users.id, id))
			.returning()

		return updatedUser
	}

	/**
	 * Delete a user
	 */
	async remove(id: string) {
		// Check if user exists
		await this.findOne(id)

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
		return await this.db
			.select()
			.from(users)
			.where(eq(users.role, role as any))
			.orderBy(desc(users.createdAt))
	}

	/**
	 * Reset user password
	 */
	async resetPassword(
		id: string,
		newPassword: string,
		initiatedBy: string = "System Administrator"
	) {
		// Check if user exists
		const user = await this.findOne(id)

		const authContext = await getAuth().$context
		const hashedPassword = await authContext.password.hash(newPassword)

		const credentialAccount = await this.db
			.select({ accountId: accounts.accountId })
			.from(accounts)
			.where(and(eq(accounts.userId, id), eq(accounts.providerId, "credential")))
			.limit(1)

		// If credential account doesn't exist, create one
		if (credentialAccount.length === 0) {
			await this.db.insert(accounts).values({
				accountId: user.id,
				providerId: "credential",
				userId: user.id,
				password: hashedPassword,
			})
		} else {
			// Use Better Auth internal adapter update path to keep auth behavior consistent
			await authContext.internalAdapter.updatePassword(user.id, hashedPassword)
		}

		// Send password reset notification email
		await this.emailService.sendPasswordResetEmail(user.email, user.name, initiatedBy)

		return {
			message: "Password reset successfully",
			id,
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
		const expiresAt = new Date(Date.now() + 1000 * 60 * 15) // 15 minutes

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

		await this.resetPassword(user.id, newPassword, "Account Owner")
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
