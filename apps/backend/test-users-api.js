/**
 * Test file for Users API
 * 
 * To run these tests, ensure the backend is running on http://localhost:3000
 * 
 * Usage:
 * 1. Start the backend: cd apps/backend && pnpm run start:dev
 * 2. Run this file: node test-users-api.js
 */

const API_BASE = 'http://localhost:3000/api/v1/users'

// Test 1: Create a new user
async function testCreateUser() {
	console.log('\n=== Test 1: Create User ===')
	
	const newUser = {
		email: `test-${Date.now()}@example.com`,
		password: 'SecurePassword123!',
		name: 'Test User',
		firstname: 'Test',
		lastname: 'User',
		role: 'super_administrator',
		phoneNumber: '+1234567890',
		address: '123 Test St',
	}

	try {
		const response = await fetch(API_BASE, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
			},
			body: JSON.stringify(newUser),
		})

		const data = await response.json()
		
		if (response.ok) {
			console.log('✅ User created successfully:', data)
			return data.id
		} else {
			console.error('❌ Failed to create user:', data)
			return null
		}
	} catch (error) {
		console.error('❌ Error:', error.message)
		return null
	}
}

// Test 2: Get all users
async function testGetAllUsers() {
	console.log('\n=== Test 2: Get All Users ===')
	
	try {
		const response = await fetch(API_BASE)
		const data = await response.json()
		
		if (response.ok) {
			console.log(`✅ Retrieved ${data.length} users`)
			console.log('First 3 users:', data.slice(0, 3))
		} else {
			console.error('❌ Failed to get users:', data)
		}
	} catch (error) {
		console.error('❌ Error:', error.message)
	}
}

// Test 3: Get user by ID
async function testGetUserById(userId) {
	console.log('\n=== Test 3: Get User By ID ===')
	
	if (!userId) {
		console.log('⏭️  Skipped (no user ID available)')
		return
	}

	try {
		const response = await fetch(`${API_BASE}/${userId}`)
		const data = await response.json()
		
		if (response.ok) {
			console.log('✅ User retrieved:', data)
		} else {
			console.error('❌ Failed to get user:', data)
		}
	} catch (error) {
		console.error('❌ Error:', error.message)
	}
}

// Test 4: Update user
async function testUpdateUser(userId) {
	console.log('\n=== Test 4: Update User ===')
	
	if (!userId) {
		console.log('⏭️  Skipped (no user ID available)')
		return
	}

	const updates = {
		phoneNumber: '+9876543210',
		address: '456 Updated Ave',
	}

	try {
		const response = await fetch(`${API_BASE}/${userId}`, {
			method: 'PATCH',
			headers: {
				'Content-Type': 'application/json',
			},
			body: JSON.stringify(updates),
		})

		const data = await response.json()
		
		if (response.ok) {
			console.log('✅ User updated successfully:', data)
		} else {
			console.error('❌ Failed to update user:', data)
		}
	} catch (error) {
		console.error('❌ Error:', error.message)
	}
}

// Test 5: Get users by role
async function testGetUsersByRole() {
	console.log('\n=== Test 5: Get Users By Role ===')
	
	try {
		const response = await fetch(`${API_BASE}?role=super_administrator`)
		const data = await response.json()
		
		if (response.ok) {
			console.log(`✅ Retrieved ${data.length} students`)
		} else {
			console.error('❌ Failed to get students:', data)
		}
	} catch (error) {
		console.error('❌ Error:', error.message)
	}
}

// Test 6: Delete user
async function testDeleteUser(userId) {
	console.log('\n=== Test 6: Delete User ===')
	
	if (!userId) {
		console.log('⏭️  Skipped (no user ID available)')
		return
	}

	try {
		const response = await fetch(`${API_BASE}/${userId}`, {
			method: 'DELETE',
		})

		const data = await response.json()
		
		if (response.ok) {
			console.log('✅ User deleted successfully:', data)
		} else {
			console.error('❌ Failed to delete user:', data)
		}
	} catch (error) {
		console.error('❌ Error:', error.message)
	}
}

// Run all tests
async function runTests() {
	console.log('🚀 Starting Users API Tests...')
	console.log('Make sure backend is running on http://localhost:3000')
	
	const userId = await testCreateUser()
	await testGetAllUsers()
	await testGetUserById(userId)
	await testUpdateUser(userId)
	await testGetUsersByRole()
	await testDeleteUser(userId)
	
	console.log('\n✨ All tests completed!')
}

runTests()
