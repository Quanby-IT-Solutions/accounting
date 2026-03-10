# Drizzle Schema Migration Guide

This guide explains how to convert your PostgreSQL types from `lms.ts` into Drizzle ORM schema.

## Overview

You have TypeScript interfaces in `apps/backend/src/common/database/lms.ts` that represent your PostgreSQL database tables. To use Drizzle ORM, you need to convert these interfaces into Drizzle schema definitions.

## Step-by-Step Process

### 1. Understanding the Structure

**Your current setup:**
- `apps/backend/src/common/database/lms.ts` - Plain TypeScript interfaces (read-only reference)
- `packages/db/src/schema.ts` - Drizzle schema definitions (for querying/inserting)

**Key difference:**
- TypeScript interfaces describe the shape of data
- Drizzle schemas define the database structure AND provide type inference

### 2. Type Mapping Reference

Here's how PostgreSQL types map to Drizzle:

| PostgreSQL | TypeScript Type | Drizzle Method |
|------------|----------------|----------------|
| `varchar(n)` | `string` | `t.varchar("name", { length: n })` or `t.text("name")` |
| `text` | `string` | `t.text("name")` |
| `boolean` | `boolean` | `t.boolean("name")` |
| `integer` | `number` | `t.integer("name")` |
| `serial` | `number` | `t.serial("name")` |
| `real` / `float` | `number` | `t.real("name")` or `t.doublePrecision("name")` |
| `timestamp` | `Date` | `t.timestamp("name")` or `t.timestamp("name", { mode: "date" })` |
| `date` | `Date` | `t.date("name", { mode: "date" })` |
| `jsonb` | `Record<string, any>` | `t.jsonb("name")` |
| `text[]` | `string[]` | `t.text("name").array()` |

### 3. Example Conversion

**From lms.ts (Interface):**
```typescript
export interface Student {
  id: string; // varchar(32)
  firstname: string; // varchar(50)
  lastname: string; // varchar(50)
  email: string; // varchar(100)
  password: string; // varchar(255)
  profile?: string | null; // varchar(255)
  address: string; // varchar(255)
  nationality: string; // varchar(100)
  birthdate: string; // varchar(100)
  gender: string; // varchar(20)
  visibleid?: string | null; // varchar(24)
  timeenrolled?: Date | null; // timestamp(6)
  lastseen?: Date | null; // timestamp(6)
  isSuspended: boolean; // default: false
  subscription?: string | null; // varchar(50)
  organization_id?: string | null; // varchar(32)
  campus_id?: string | null; // varchar(32)
  department_id?: string | null; // varchar(32)
  school_id?: string | null; // varchar(32)
}
```

**To Drizzle Schema:**
```typescript
export const students = createTable("student", t => ({
  id: t.varchar("id", { length: 32 }).primaryKey(),
  firstname: t.varchar("firstname", { length: 50 }).notNull(),
  lastname: t.varchar("lastname", { length: 50 }).notNull(),
  email: t.varchar("email", { length: 100 }).notNull().unique(),
  password: t.varchar("password", { length: 255 }).notNull(),
  profile: t.varchar("profile", { length: 255 }),
  address: t.varchar("address", { length: 255 }).notNull(),
  nationality: t.varchar("nationality", { length: 100 }).notNull(),
  birthdate: t.varchar("birthdate", { length: 100 }).notNull(),
  gender: t.varchar("gender", { length: 20 }).notNull(),
  visibleid: t.varchar("visibleid", { length: 24 }).default("Q-6431-304442"),
  timeenrolled: t.timestamp("timeenrolled", { mode: "date" }).defaultNow(),
  lastseen: t.timestamp("lastseen", { mode: "date" }),
  isSuspended: t.boolean("isSuspended").default(false).notNull(),
  subscription: t.varchar("subscription", { length: 50 }).default("freetrial"),
  organizationId: t.varchar("organization_id", { length: 32 }),
  campusId: t.varchar("campus_id", { length: 32 }),
  departmentId: t.varchar("department_id", { length: 32 }),
  schoolId: t.varchar("school_id", { length: 32 }),
}))
```

### 4. Handling Enums

**From lms.ts:**
```typescript
export type RegistrationType = 'student' | 'teacher';
```

**In Drizzle:**
```typescript
import { pgEnum } from "drizzle-orm/pg-core"

// Define enum
export const registrationTypeEnum = pgEnum("registration_type", ["student", "teacher"])

// Use in table
export const verifications = createTable("verification", t => ({
  email: t.varchar("email", { length: 255 }).notNull(),
  token: t.varchar("token", { length: 255 }).notNull(),
  registrationType: registrationTypeEnum("registration_type").default("student"),
}))
```

### 5. Handling Relations

**Example with Foreign Keys:**
```typescript
export const courses = createTable("course", t => ({
  id: t.varchar("id", { length: 32 }).primaryKey(),
  teacherid: t.varchar("teacherid", { length: 32 }).notNull()
    .references(() => teachers.id, { onDelete: "cascade" }),
  languageid: t.integer("languageid").notNull()
    .references(() => languages.id),
  course: t.varchar("course", { length: 255 }).notNull(),
  // ... other fields
}))

// Define relations
export const courseRelations = defineRelations({ courses, teachers, languages }, r => ({
  courses: {
    teacher: r.one.teachers({
      from: r.courses.teacherid,
      to: r.teachers.id,
    }),
    language: r.one.languages({
      from: r.courses.languageid,
      to: r.languages.id,
    }),
  },
}))
```

### 6. Recommended Approach

**Option A: Incremental Migration (Recommended)**
Convert tables one module at a time:

1. Start with core tables (Student, Teacher, Course)
2. Add related tables (Class, Assignment, etc.)
3. Add SCORM tables
4. Add forum/messaging tables

**Option B: Side-by-Side**
Keep both `lms.ts` (for reference) and Drizzle schemas until fully migrated.

### 7. Practical Example - Complete Table

Here's a complete example with a medium-complexity table:

```typescript
// From lms.ts
export interface Assignment {
  courseid: string;
  title: string;
  details: string;
  deadline: string;
  attachments?: string | null;
  time: Date;
  id: number;
  classid?: number | null;
  resubmit_limit?: number | null;
  grading_method?: string | null;
  rubric_id?: number | null;
}

// To Drizzle
export const assignments = createTable("assignment", t => ({
  id: t.serial("id").primaryKey(),
  courseid: t.varchar("courseid", { length: 32 }).notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  title: t.varchar("title", { length: 255 }).notNull(),
  details: t.text("details").notNull(),
  deadline: t.varchar("deadline", { length: 255 }).notNull(),
  attachments: t.text("attachments"),
  time: t.timestamp("time", { mode: "date" }).defaultNow().notNull(),
  classid: t.integer("classid")
    .references(() => classes.id, { onDelete: "cascade" }),
  resubmitLimit: t.integer("resubmit_limit").default(1),
  gradingMethod: t.text("grading_method"),
  rubricId: t.integer("rubric_id")
    .references(() => gradingRubrics.id, { onDelete: "set null" }),
}))
```

## Common Patterns

### Pattern 1: Timestamp Fields
```typescript
// Auto-updated timestamps
createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull()
  .$onUpdate(() => new Date()),
```

### Pattern 2: JSONB Fields
```typescript
// For flexible JSON data
interactions: t.jsonb("interactions").$type<Record<string, any>>(),
```

### Pattern 3: Array Fields
```typescript
// Text arrays
targetAudience: t.text("target_audience").array(),
```

### Pattern 4: Composite Primary Keys
```typescript
export const studentClass = createTable(
  "student_class",
  t => ({
    studentid: t.varchar("studentid", { length: 32 }).notNull(),
    classid: t.integer("classid").notNull(),
    pending: t.boolean("pending").default(false).notNull(),
    id: t.serial("id"),
  }),
  t => [
    primaryKey({ columns: [t.studentid, t.classid] }),
    index("student_class_idx").on(t.studentid),
  ]
)
```

## Migration Workflow

### Step 1: Create Schema File
```bash
# Create a new schema file for LMS tables
touch packages/db/src/lms-schema.ts
```

### Step 2: Add Enums
```typescript
// packages/db/src/lms-schema.ts
import { pgEnum } from "drizzle-orm/pg-core"
import { createTable } from "./utils/table.js"

export const registrationTypeEnum = pgEnum("registration_type", ["student", "teacher"])
export const userTypeEnum = pgEnum("user_type", ["student", "teacher"])
export const reportStatusEnum = pgEnum("report_status", ["pending", "submitted", "reviewed", "resolved"])
// ... add all enums
```

### Step 3: Add Tables
```typescript
// Add tables one by one
export const students = createTable("student", t => ({ /* ... */ }))
export const teachers = createTable("teacher", t => ({ /* ... */ }))
export const courses = createTable("course", t => ({ /* ... */ }))
```

### Step 4: Add Relations
```typescript
import { defineRelations } from "drizzle-orm"

export const lmsRelations = defineRelations({ 
  students, 
  teachers, 
  courses,
  // ... all tables
}, r => ({
  students: {
    classes: r.many.studentClasses(),
    assignments: r.many.studentAssignments(),
  },
  // ... define all relations
}))
```

### Step 5: Export Schema
```typescript
// packages/db/src/lms-schema.ts
export const lmsSchema = Object.assign(
  {
    students,
    teachers,
    courses,
    // ... all tables
  },
  lmsRelations
)
```

### Step 6: Merge with Main Schema
```typescript
// packages/db/src/schema.ts
import { lmsSchema } from "./lms-schema.js"

export const schema = Object.assign(
  {
    users,
    sessions,
    accounts,
    verifications,
    todos,
  },
  lmsSchema,
  relations
)
```

### Step 7: Generate Migration
```bash
cd packages/db
pnpm drizzle-kit generate
```

### Step 8: Run Migration
```bash
pnpm drizzle-kit migrate
```

## Usage After Migration

Once migrated, you can use Drizzle's type-safe queries:

```typescript
import { db } from "@repo/db"
import { students, courses } from "@repo/db/schema"
import { eq } from "drizzle-orm"

// Insert
const newStudent = await db.insert(students).values({
  id: "student-123",
  firstname: "John",
  lastname: "Doe",
  email: "john@example.com",
  // TypeScript will validate all required fields!
}).returning()

// Query
const student = await db.query.students.findFirst({
  where: eq(students.id, "student-123"),
  with: {
    classes: true, // Include relations
  },
})

// Update
await db.update(students)
  .set({ lastseen: new Date() })
  .where(eq(students.id, "student-123"))

// Delete
await db.delete(students)
  .where(eq(students.id, "student-123"))
```

## Tips & Best Practices

1. **Start Small**: Begin with 5-10 core tables
2. **Test Migrations**: Always test in development first
3. **Backup Database**: Before running migrations on production
4. **Use Transactions**: For data migrations
5. **Keep lms.ts**: Use as reference documentation
6. **Add Indexes**: For frequently queried columns
7. **Name Consistency**: Use camelCase in schema, snake_case in database
8. **Type Safety**: Let Drizzle infer types - don't manually maintain interfaces

## Next Steps

1. Create `packages/db/src/lms-schema.ts`
2. Start with core enums (RegistrationType, UserType, etc.)
3. Add Student and Teacher tables first
4. Test with simple queries
5. Gradually add more tables
6. Define relations as you go

## Need Help?

Common issues:
- **Column not found**: Check column name casing (snake_case vs camelCase)
- **Type mismatch**: Verify Drizzle type matches PostgreSQL type
- **Migration fails**: Check for circular dependencies in foreign keys
- **Slow queries**: Add indexes with `.index()` in table definition

---

**Remember:** Drizzle schema is the source of truth. Once migrated, you can delete or archive `lms.ts` - Drizzle will generate types automatically!
