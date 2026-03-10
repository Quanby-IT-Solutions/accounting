# Users API

This module provides full CRUD operations for user management, including secure password hashing using bcrypt.

## Endpoints

### 1. Create User
**POST** `/api/v1/users`

Creates a new user with a hashed password.

**Request Body:**
```json
{
  "email": "john@example.com",
  "password": "securepassword123",
  "name": "John Doe",
  "firstname": "John",
  "lastname": "Doe",
  "role": "student",
  "phoneNumber": "+1234567890",
  "address": "123 Main St",
  "nationality": "US",
  "birthdate": "1995-01-15",
  "gender": "male",
  "job": "Software Engineer"
}
```

**Required Fields:**
- `email` (string, email format)
- `password` (string, min 8 characters)
- `name` (string, min 1 character)

**Optional Fields:**
- `firstname` (string)
- `lastname` (string)
- `role` (enum: "student" | "teacher" | "dean" | "administrator", default: "student")
- `phoneNumber` (string)
- `address` (string)
- `nationality` (string)
- `birthdate` (string, ISO date)
- `gender` (string)
- `job` (string)

**Response:** `201 Created`
```json
{
  "id": "uuid-here",
  "email": "john@example.com",
  "name": "John Doe",
  "firstname": "John",
  "lastname": "Doe",
  "role": "student",
  "phoneNumber": "+1234567890",
  "address": "123 Main St",
  "nationality": "US",
  "birthdate": "1995-01-15",
  "gender": "male",
  "emailVerified": false,
  "createdAt": "2024-01-15T10:00:00.000Z",
  "updatedAt": "2024-01-15T10:00:00.000Z"
}
```

### 2. Get All Users
**GET** `/api/v1/users`

Retrieves all users.

**Query Parameters:**
- `role` (optional) - Filter users by role (student | teacher | dean | administrator)

**Response:** `200 OK`
```json
[
  {
    "id": "uuid-1",
    "email": "john@example.com",
    "name": "John Doe",
    "role": "student",
    ...
  },
  {
    "id": "uuid-2",
    "email": "jane@example.com",
    "name": "Jane Smith",
    "role": "teacher",
    ...
  }
]
```

### 3. Get User by ID
**GET** `/api/v1/users/:id`

Retrieves a specific user by their ID.

**Response:** `200 OK`
```json
{
  "id": "uuid-here",
  "email": "john@example.com",
  "name": "John Doe",
  "role": "student",
  ...
}
```

**Error Response:** `404 Not Found`
```json
{
  "statusCode": 404,
  "message": "User with ID uuid-here not found"
}
```

### 4. Update User
**PATCH** `/api/v1/users/:id`

Updates an existing user.

**Request Body:** (all fields optional)
```json
{
  "email": "newemail@example.com",
  "name": "John Updated",
  "firstname": "John",
  "lastname": "Updated",
  "role": "teacher",
  "phoneNumber": "+0987654321",
  "address": "456 Oak Ave",
  "image": "https://example.com/avatar.jpg",
  "isSuspended": false
}
```

**Response:** `200 OK`
```json
{
  "id": "uuid-here",
  "email": "newemail@example.com",
  "name": "John Updated",
  "updatedAt": "2024-01-15T11:00:00.000Z",
  ...
}
```

### 5. Delete User
**DELETE** `/api/v1/users/:id`

Deletes a user.

**Response:** `200 OK`
```json
{
  "message": "User deleted successfully",
  "id": "uuid-here"
}
```

## Security Features

### Password Hashing
- Passwords are hashed using **bcryptjs** with a salt rounds of 10
- Passwords are never stored in plain text
- Password hashes are stored in the `accounts` table following Better-Auth's pattern

### Account Creation Flow
1. User data is validated using Zod schemas
2. Email uniqueness is checked
3. Password is hashed with bcrypt (10 salt rounds)
4. User record is created in `users` table
5. Account record is created in `accounts` table with hashed password
6. User data is returned (password excluded)

## Error Responses

### 409 Conflict
Returned when trying to create a user with an existing email or update to an email that's already taken.
```json
{
  "statusCode": 409,
  "message": "User with this email already exists"
}
```

### 404 Not Found
Returned when trying to access/update/delete a non-existent user.
```json
{
  "statusCode": 404,
  "message": "User with ID uuid-here not found"
}
```

### 400 Bad Request
Returned when validation fails (invalid email, password too short, etc.).
```json
{
  "statusCode": 400,
  "message": ["password must be at least 8 characters"],
  "error": "Bad Request"
}
```

## Database Schema

The module interacts with two main tables:

### `users` Table
- Stores user profile information
- Includes roles (student, teacher, dean, administrator)
- Contains personal and organizational fields

### `accounts` Table
- Stores authentication credentials
- Links to users via `userId` foreign key
- Stores hashed passwords for credential-based auth
- Follows Better-Auth's authentication pattern

## Usage Examples

### Create a Student
```bash
curl -X POST http://localhost:3000/api/v1/users \
  -H "Content-Type: application/json" \
  -d '{
    "email": "student@university.edu",
    "password": "SecurePass123!",
    "name": "Alice Student",
    "firstname": "Alice",
    "lastname": "Student",
    "role": "student"
  }'
```

### Create a Teacher
```bash
curl -X POST http://localhost:3000/api/v1/users \
  -H "Content-Type: application/json" \
  -d '{
    "email": "teacher@university.edu",
    "password": "TeacherPass456!",
    "name": "Bob Professor",
    "firstname": "Bob",
    "lastname": "Professor",
    "role": "teacher",
    "job": "Associate Professor"
  }'
```

### Get All Students
```bash
curl http://localhost:3000/api/v1/users?role=student
```

### Update User
```bash
curl -X PATCH http://localhost:3000/api/v1/users/uuid-here \
  -H "Content-Type: application/json" \
  -d '{
    "phoneNumber": "+1234567890",
    "address": "New Address"
  }'
```

### Delete User
```bash
curl -X DELETE http://localhost:3000/api/v1/users/uuid-here
```
