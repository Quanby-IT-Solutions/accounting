import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateUserSchema,
	UpdateUserSchema,
	UserIdSchema,
	UserSchema,
	UserListQuerySchema,
	ResetPasswordSchema,
	ForgotPasswordRequestSchema,
	ForgotPasswordResetSchema,
	UserEsignSchema,
	UpdateUserEsignSchema,
} from "./users.schema.js"

export const usersContract = {
	/**
	 * List all users
	 * GET /users
	 */
	list: oc
		.route({
			method: "GET",
			path: "/users",
			summary: "List all users",
			description: "Retrieve all users with optional role filter",
			tags: ["Users"],
		})
		.input(UserListQuerySchema)
		.output(z.array(UserSchema)),

	/**
	 * Get a single user by ID
	 * GET /users/{id}
	 */
	get: oc
		.route({
			method: "GET",
			path: "/users/{id}",
			summary: "Get user by ID",
			description: "Retrieve a single user by their ID",
			tags: ["Users"],
		})
		.input(UserIdSchema)
		.output(UserSchema),

	/**
	 * Create a new user
	 * POST /users
	 */
	create: oc
		.route({
			method: "POST",
			path: "/users",
			summary: "Create user",
			description: "Create a new user with hashed password",
			tags: ["Users"],
		})
		.input(CreateUserSchema)
		.output(UserSchema),

	/**
	 * Update a user
	 * PATCH /users/{id}
	 */
	update: oc
		.route({
			method: "PATCH",
			path: "/users/{id}",
			summary: "Update user",
			description: "Update an existing user",
			tags: ["Users"],
		})
		.input(UpdateUserSchema)
		.output(UserSchema),

	/**
	 * Delete a user
	 * DELETE /users/{id}
	 */
	delete: oc
		.route({
			method: "DELETE",
			path: "/users/{id}",
			summary: "Delete user",
			description: "Delete a user by ID",
			tags: ["Users"],
		})
		.input(UserIdSchema)
		.output(
			z.object({
				message: z.string(),
				id: z.string(),
			})
		),

	/**
	 * Reset user password
	 * POST /users/{id}/reset-password
	 */
	resetPassword: oc
		.route({
			method: "POST",
			path: "/users/{id}/reset-password",
			summary: "Reset user password",
			description: "Reset a user's password",
			tags: ["Users"],
		})
		.input(ResetPasswordSchema)
			.output(
				z.object({
					message: z.string(),
					id: z.string(),
				})
			),

	/**
	 * Request forgot-password reset email
	 * POST /users/forgot-password/request
	 */
	requestForgotPassword: oc
		.route({
			method: "POST",
			path: "/users/forgot-password/request",
			summary: "Request forgot password",
			description: "Validate email and send password reset link",
			tags: ["Users"],
		})
		.input(ForgotPasswordRequestSchema)
		.output(
			z.object({
				message: z.string(),
			})
		),

	/**
	 * Complete forgot-password reset
	 * POST /users/forgot-password/reset
	 */
	completeForgotPassword: oc
		.route({
			method: "POST",
			path: "/users/forgot-password/reset",
			summary: "Complete forgot password",
			description: "Reset password using token from reset email link",
			tags: ["Users"],
		})
		.input(ForgotPasswordResetSchema)
		.output(
			z.object({
				message: z.string(),
			})
		),

	/**
	 * Get user e-signature
	 * GET /users/{id}/esign
	 */
	getEsign: oc
		.route({
			method: "GET",
			path: "/users/{id}/esign",
			summary: "Get user e-signature",
			description: "Retrieve e-signature URL for a user",
			tags: ["Users"],
		})
		.input(UserIdSchema)
		.output(UserEsignSchema),

	/**
	 * Save user e-signature
	 * POST /users/{id}/esign
	 */
	setEsign: oc
		.route({
			method: "POST",
			path: "/users/{id}/esign",
			summary: "Set user e-signature",
			description: "Create or update a user's e-signature URL",
			tags: ["Users"],
		})
		.input(UpdateUserEsignSchema)
		.output(UserEsignSchema),
}
