/**
 * TypeScript types generated from PostgreSQL database schema
 * Database: phc
 * Generated: 2026-02-13
 */

// ============================================================================
// ENUMS AND TYPE ALIASES
// ============================================================================

export type RegistrationType = 'student' | 'teacher';
export type UserType = 'student' | 'teacher';
export type ReportStatus = 'pending' | 'submitted' | 'reviewed' | 'resolved';
export type ReportPriority = 'normal' | 'low' | 'high';
export type SeverityLevel = 'low' | 'medium' | 'high';
export type CompletionStatus = 'unknown' | 'completed' | 'incomplete' | 'not_attempted';
export type SuccessStatus = 'unknown' | 'passed' | 'failed';
export type ScormItemType = 'sco' | 'asset';
export type QuestionType = 'multiple_choice' | 'true_false' | 'short_answer' | 'essay';
export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';
export type BillingCycle = 'monthly' | 'yearly';

// ============================================================================
// TABLE TYPES
// ============================================================================

export interface AdminOptions {
  type: string;
  value: string;
}

export interface Administrator {
  id: string; // varchar(32)
  firstname: string; // varchar(50)
  lastname: string; // varchar(50)
  email: string; // varchar(100)
  role: string; // varchar(255), default: 'Admin'
  password: string; // varchar(255)
  profile?: string | null; // varchar(255)
  esign?: string | null; // varchar(255)
  lastseen?: Date | null; // timestamp(6)
  studentid?: string | null; // varchar(32)
  school_id?: string | null; // varchar(32)
  organization_id?: string | null; // varchar(32)
  phone_number?: string | null; // varchar(20)
}

export interface AssessmentCriteriaGrade {
  id: number;
  grade_id: number;
  criteria_id: number;
  points_earned: number; // real
  max_points: number; // real
  level_achieved?: string | null; // varchar(100)
  comments?: string | null; // text
}

export interface AssessmentGrade {
  id: number;
  assessment_id: string; // varchar(32)
  student_id: string; // varchar(32)
  total_points: number; // real
  max_points: number; // real
  percentage: number; // real
  letter_grade?: string | null; // varchar(5)
  graded_by?: string | null; // varchar(32)
  graded_at?: Date | null; // timestamp(6)
  feedback?: string | null; // text
  created_at: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  updated_at: Date; // timestamp(6)
}

export interface AssessmentItem {
  assessmentid: string; // varchar(32)
  question: string; // varchar(255)
  type: string; // varchar(30)
  answer: string; // text
  options?: string | null; // text
  id: number;
  question_bank_id?: number | null;
  time_limit?: number | null; // real
}

export interface AssessmentTasksTaken {
  studentid: string; // varchar(32)
  assessmentid: string; // varchar(32)
  takenpoints: number; // real
  datetaken: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: number;
}

export interface Assessment {
  courseid: string; // varchar(32)
  title: string; // varchar(255)
  details: string; // text
  deadline: string; // varchar(255)
  attachments?: string | null; // text
  settings?: string | null; // varchar(255)
  id: string; // varchar(32)
  time: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  lessonid?: number | null;
  topicid?: number | null;
  classid?: number | null;
  pretest?: boolean | null;
  retake_limit?: number | null; // default: 1
  grading_method?: string | null; // text
  rubric_id?: number | null;
}

export interface AssignmentCriteriaGrade {
  id: number;
  grade_id: number;
  criteria_id: number;
  points_earned: number; // real
  max_points: number; // real
  level_achieved?: string | null; // varchar(100)
  comments?: string | null; // text
}

export interface AssignmentGrade {
  id: number;
  assignment_id: number;
  student_id: string; // varchar(32)
  total_points: number; // real
  max_points: number; // real
  percentage: number; // real
  letter_grade?: string | null; // varchar(5)
  graded_by?: string | null; // varchar(32)
  graded_at?: Date | null; // timestamp(6)
  feedback?: string | null; // text
  created_at: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  updated_at: Date; // timestamp(6)
}

export interface Assignment {
  courseid: string; // varchar(32)
  title: string; // varchar(255)
  details: string; // text
  deadline: string; // varchar(255)
  attachments?: string | null; // text
  time: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: number;
  classid?: number | null;
  resubmit_limit?: number | null; // default: 1
  grading_method?: string | null; // text
  rubric_id?: number | null;
}

export interface Attachment {
  id: number;
  topicid: string; // varchar(32)
  attachment: string; // text
  type?: string | null; // varchar(15)
  timestamp?: number | null; // default: 0
  quiz_id?: string | null; // varchar(32)
  created_at?: Date | null; // timestamp(6), default: CURRENT_TIMESTAMP
}

export interface AudioFile {
  id: number;
  audio_file: string; // varchar(255)
}

export interface Campus {
  id: string; // varchar(32)
  organization_id: string; // varchar(32)
  name: string; // varchar(100)
  address?: string | null; // varchar(255)
  is_main_campus?: boolean | null; // default: false
  created_at?: Date | null; // timestamp(6), default: CURRENT_TIMESTAMP
  school_id?: string | null; // varchar(32)
}

export interface CensoredWord {
  id: number;
  word: string; // varchar(100)
  description?: string | null; // varchar(255)
  severity: SeverityLevel; // varchar(20), default: 'medium'
  category?: string | null; // varchar(50)
  addedby: string; // varchar(32)
  createdat: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  isactive: boolean; // default: true
  updatedat: Date; // timestamp(6)
}

export interface Class {
  courseid: string; // varchar(32)
  class: string; // varchar(255)
  classcode: string; // varchar(30)
  schedule: string; // varchar(255)
  autoaccepts: boolean; // default: true
  id: number;
  duration?: number | null;
}

export interface CourseEvaluation {
  id: string; // varchar(32)
  course_id: string; // varchar(32)
  student_id: string; // varchar(32)
  overall_rating: number;
  content_quality: number;
  difficulty: number;
  materials: number;
  strengths?: string | null; // text
  improvements?: string | null; // text
  additional_feedback?: string | null; // text
  recommend: boolean; // default: true
  submitted_at: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  status: string; // varchar(30), default: 'submitted'
  admin_notes?: string | null; // text
  reviewed_by?: string | null; // varchar(32)
  reviewed_at?: Date | null; // timestamp(6)
}

export interface CourseForumPost {
  id: number;
  postid: string; // varchar(32)
  body: string; // text
  author_studentid?: string | null; // varchar(32)
  author_teacherid?: string | null; // varchar(32)
  createdat: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  threadid: number;
  updatedat: Date; // timestamp(6)
  isdeleted: boolean; // default: false
  isedited: boolean; // default: false
  parentpostid?: number | null;
}

export interface CourseForumThread {
  id: number;
  threadid: string; // varchar(32)
  courseid: string; // varchar(32)
  title: string; // varchar(255)
  body?: string | null; // text
  createdat: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  islocked: boolean; // default: false
  ispinned: boolean; // default: false
  updatedat: Date; // timestamp(6)
  author_studentid?: string | null; // varchar(32)
  author_teacherid?: string | null; // varchar(32)
}

export interface CoursePostReport {
  id: number;
  reportid: string; // varchar(32)
  post_id: number;
  reason_id: number;
  reporter_studentid?: string | null; // varchar(32)
  reporter_teacherid?: string | null; // varchar(32)
  description?: string | null; // text
  status: ReportStatus; // varchar(30), default: 'pending'
  priority: ReportPriority; // varchar(20), default: 'normal'
  reviewed_by?: string | null; // varchar(32)
  admin_notes?: string | null; // text
  resolution?: string | null; // varchar(50)
  reviewedAt?: Date | null; // timestamp(6)
  resolvedAt?: Date | null; // timestamp(6)
  createdat: Date; // timestamp(6), default: CURRENT_TIMESTAMP
}

export interface CourseThreadReport {
  id: number;
  reportid: string; // varchar(32)
  thread_id: number;
  reason_id: number;
  reporter_studentid?: string | null; // varchar(32)
  reporter_teacherid?: string | null; // varchar(32)
  description?: string | null; // text
  status: ReportStatus; // varchar(30), default: 'pending'
  priority: ReportPriority; // varchar(20), default: 'normal'
  reviewed_by?: string | null; // varchar(32)
  admin_notes?: string | null; // text
  resolution?: string | null; // varchar(50)
  reviewedAt?: Date | null; // timestamp(6)
  resolvedAt?: Date | null; // timestamp(6)
  createdat: Date; // timestamp(6), default: CURRENT_TIMESTAMP
}

export interface CourseTimeTracking {
  id: number;
  student_id: string; // varchar(32)
  course_id: string; // varchar(32)
  session_date: Date; // date, default: CURRENT_TIMESTAMP
  total_time: number; // default: 0
  last_activity: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  is_active: boolean; // default: true
  created_at: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  updated_at: Date; // timestamp(6)
}

export interface Course {
  teacherid: string; // varchar(32)
  languageid: number;
  course: string; // varchar(255)
  difficulty: number; // real
  id: string; // varchar(32)
  details?: string | null; // text
  filter?: string | null; // varchar(255)
  image?: string | null; // varchar(255)
  objectives?: string | null; // text
  target_audience?: string[] | null; // text[]
  technical_requirements?: string[] | null; // text[]
  pretest?: boolean | null; // default: false
}

export interface Department {
  id: string; // varchar(32)
  campus_id: string; // varchar(32)
  name: string; // varchar(100)
  code?: string | null; // varchar(20)
  head_teacher_id?: string | null; // varchar(32)
  description?: string | null; // text
  created_at?: Date | null; // timestamp(6), default: CURRENT_TIMESTAMP
}

export interface GradingCriteria {
  id: number;
  rubric_id: number;
  criteria_name: string; // varchar(255)
  description?: string | null; // text
  weight: number; // real, default: 1.0
  max_points: number; // real
  order_index: number; // default: 0
}

export interface GradingPerformanceLevel {
  id: number;
  criteria_id: number;
  level_name: string; // varchar(100)
  description?: string | null; // text
  points: number; // real
  order_index: number; // default: 0
}

export interface GradingRubric {
  id: number;
  name: string; // varchar(255)
  description?: string | null; // text
  rubric_type: string; // varchar(30)
  total_points: number; // real
  created_by: string; // varchar(32)
  is_template: boolean; // default: false
  is_active: boolean; // default: true
  created_at: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  updated_at: Date; // timestamp(6)
}

export interface Interest {
  senderid: string; // varchar(32)
  interest: string; // text
  timestamp: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  status: string; // varchar(30)
  id: number;
}

export interface LabMeeting {
  labid: number;
  teacherid: string; // varchar(32)
  meetingcode: string; // varchar(100)
  participants: number; // real, default: 1
  starttime: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  endtime?: Date | null; // timestamp(6)
  id: string; // varchar(32)
}

export interface Language {
  language: string; // varchar(50)
  id: number;
}

export interface Lesson {
  courseid: string; // varchar(32)
  title: string; // varchar(255)
  details: string; // text
  attachments?: string | null; // text
  difficulty: number; // real, default: 3
  background?: string | null; // varchar(255)
  time: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: number;
}

export interface LessonTaken {
  studentid: string; // varchar(32)
  lessonid: number;
  progress: number; // real, default: 0.0
  starttime: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  endtime?: Date | null; // timestamp(6)
  id: number;
}

export interface Meeting {
  classid: number;
  teacherid: string; // varchar(32)
  meetingcode: string; // varchar(100)
  participants: number; // real, default: 1
  starttime: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  endtime?: Date | null; // timestamp(6)
  id: string; // varchar(32)
}

export interface MessageReport {
  id: number;
  reportid: string; // varchar(32)
  message_id: number;
  reason_id: number;
  reporter_studentid?: string | null; // varchar(32)
  reporter_teacherid?: string | null; // varchar(32)
  description?: string | null; // text
  status: ReportStatus; // varchar(30), default: 'pending'
  priority: ReportPriority; // varchar(20), default: 'normal'
  reviewed_by?: string | null; // varchar(32)
  admin_notes?: string | null; // text
  resolution?: string | null; // varchar(50)
  reviewedAt?: Date | null; // timestamp(6)
  resolvedAt?: Date | null; // timestamp(6)
  createdat: Date; // timestamp(6), default: CURRENT_TIMESTAMP
}

export interface Message {
  senderid: string; // varchar(32)
  recipientid: string; // varchar(32)
  message: string; // text
  timestamp: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  status: string; // varchar(30)
  id: number;
}

export interface ModerationAction {
  id: number;
  actionid: string; // varchar(32)
  target_type: string; // varchar(30)
  target_id: string; // varchar(32)
  action_type: string; // varchar(30)
  admin_id: string; // varchar(32)
  reason?: string | null; // varchar(255)
  notes?: string | null; // text
  createdat: Date; // timestamp(6), default: CURRENT_TIMESTAMP
}

export interface Notification {
  senderid: string; // varchar(32)
  recipientid: string; // varchar(32)
  title: string; // varchar(255)
  message: string; // text
  timestamp: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  type: string; // varchar(255), default: 'notif'
  status: string; // varchar(30)
  id: number;
}

export interface Organization {
  id: string; // varchar(32)
  name: string; // varchar(100)
  code?: string | null; // varchar(20)
  address?: string | null; // varchar(255)
  created_at?: Date | null; // timestamp(6), default: CURRENT_TIMESTAMP
}

export interface PracticeTask {
  practiceid: number;
  task: string; // varchar(255)
  description: string; // varchar(255)
  totalpoints: number; // real
  id: number;
}

export interface PracticeTaskTaken {
  studentid: string; // varchar(32)
  taskid: number;
  takenpoints: number; // real
  datetaken: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: number;
}

export interface Practice {
  languageid: number;
  practice: string; // varchar(255)
  description: string; // varchar(255)
  id: number;
}

export interface ProficiencyStamp {
  studentid: string; // varchar(32)
  languageid: number;
  spoints: number; // real, default: 0.0
  lpoints: number; // real, default: 0.0
  rpoints: number; // real, default: 0.0
  speaks: number; // real, default: 0.0
  listens: number; // real, default: 0.0
  reads: number; // real, default: 0.0
  id: number;
  stamp: Date; // timestamp(6), default: CURRENT_TIMESTAMP
}

export interface QuestionBank {
  id: number;
  question: string; // varchar(500)
  type: string; // varchar(30)
  answer: string; // text
  options?: string | null; // text
  category?: string | null; // varchar(100)
  created_by: string; // varchar(32)
}

export interface ReadAttachment {
  student_id: string; // varchar(32)
  attachment_id: number;
  is_read?: boolean | null; // default: false
  id: number;
}

export interface ReadTopic {
  id: number;
  student_id: string; // varchar(32)
  topic_id: string; // varchar(32)
  is_finished?: boolean | null; // default: false
  finished_at?: Date | null; // timestamp(6), default: CURRENT_TIMESTAMP
}

export interface ReportReason {
  id: number;
  code: string; // varchar(30)
  name: string; // varchar(100)
  description?: string | null; // varchar(255)
  isActive: boolean; // default: true
  createdat: Date; // timestamp(6), default: CURRENT_TIMESTAMP
}

export interface ReportStatistic {
  id: number;
  report_type: string; // varchar(30)
  reason_code: string; // varchar(30)
  status: string; // varchar(30)
  count: number; // default: 0
  date: Date; // date
}

export interface ResultSpeechAnalyzer {
  id: number;
  audio_id: number;
  fluency?: number | null;
  pronunciation?: number | null;
  intonation?: number | null;
  grammar?: number | null;
  vocabulary?: number | null;
  areas_for_improvement?: string | null; // text
  created_at?: Date | null; // timestamp(6), default: CURRENT_TIMESTAMP
  speech_analyer_items_id?: number | null;
}

export interface School {
  id: string; // varchar(32)
  organization_id: string; // varchar(32)
  name: string; // varchar(100)
  code?: string | null; // varchar(20)
  created_at?: Date | null; // timestamp(6), default: CURRENT_TIMESTAMP
}

export interface ScormCmiData {
  id: string; // varchar(32)
  registration_id: string; // varchar(32)
  item_id: string; // varchar(32)
  completion_status?: CompletionStatus | null; // varchar(20), default: 'unknown'
  success_status?: SuccessStatus | null; // varchar(20), default: 'unknown'
  score_scaled?: number | null; // double precision
  score_raw?: number | null; // double precision
  score_min?: number | null; // double precision
  score_max?: number | null; // double precision
  session_time?: number | null; // double precision
  total_time?: number | null; // double precision
  location?: string | null; // text
  suspend_data?: string | null; // text
  entry?: string | null; // varchar(20)
  exit?: string | null; // varchar(20)
  interactions?: Record<string, any> | null; // jsonb
  objectives?: Record<string, any> | null; // jsonb
  comments_learner?: Record<string, any> | null; // jsonb
  comments_lms?: Record<string, any> | null; // jsonb
  adl_data?: Record<string, any> | null; // jsonb
  updated_at: Date; // timestamp(6)
}

export interface ScormCourse {
  id: string; // varchar(32)
  teacher_id: string; // varchar(32)
  title: string; // varchar(255)
  description?: string | null; // text
  version?: string | null; // varchar(50), default: '1.0'
  author?: string | null; // varchar(255)
  duration_estimate?: number | null; // default: 0
  difficulty_level?: DifficultyLevel | null; // varchar(20), default: 'beginner'
  language?: string | null; // varchar(10), default: 'en'
  created_at?: Date | null; // timestamp, default: CURRENT_TIMESTAMP
  updated_at?: Date | null; // timestamp, default: CURRENT_TIMESTAMP
}

export interface ScormGeneratedPackage {
  id: string; // varchar(32)
  course_id: string; // varchar(32)
  package_title: string; // varchar(255)
  file_name: string; // varchar(255)
  file_path: string; // varchar(500)
  file_size?: number | null; // default: 0
  download_count?: number | null; // default: 0
  scorm_version?: string | null; // varchar(50), default: 'SCORM 2004 4th Edition'
  manifest_xml?: string | null; // text
  created_at?: Date | null; // timestamp, default: CURRENT_TIMESTAMP
}

export interface ScormItem {
  id: string; // varchar(32)
  package_id: string; // varchar(32)
  identifier: string; // varchar(255)
  parent_identifier?: string | null; // varchar(255)
  title: string; // varchar(255)
  type: ScormItemType; // varchar(20), default: 'sco'
  launch_data?: string | null; // text
  completion_threshold?: Record<string, any> | null; // jsonb
  time_limit_action?: string | null; // varchar(50)
  url?: string | null; // varchar(255)
  order_index: number; // default: 0
  sequencing_data?: Record<string, any> | null; // jsonb
}

export interface ScormLesson {
  id: string; // varchar(32)
  course_id: string; // varchar(32)
  title: string; // varchar(255)
  content: string; // text
  order_index: number; // default: 0
  duration_estimate?: number | null; // default: 0
  objectives?: string | null; // text
  created_at?: Date | null; // timestamp, default: CURRENT_TIMESTAMP
  updated_at?: Date | null; // timestamp, default: CURRENT_TIMESTAMP
}

export interface ScormPackage {
  id: string; // varchar(32)
  course_id: string; // varchar(32)
  title: string; // varchar(255)
  version: string; // varchar(50), default: '2004 4th Edition'
  base_url: string; // varchar(255)
  manifest_path: string; // varchar(255)
  shared_data_definitions?: Record<string, any> | null; // jsonb
  objectives_global_to_system?: boolean | null; // default: true
  created_at: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  updated_at: Date; // timestamp(6)
  teacher_id?: string | null; // varchar(32)
}

export interface ScormQuestionOption {
  id: string; // varchar(32)
  question_id: string; // varchar(32)
  option_text: string; // text
  is_correct?: boolean | null; // default: false
  order_index: number; // default: 0
  feedback?: string | null; // text
  created_at?: Date | null; // timestamp, default: CURRENT_TIMESTAMP
}

export interface ScormQuizQuestion {
  id: string; // varchar(32)
  quiz_id: string; // varchar(32)
  question_text: string; // text
  question_type?: QuestionType | null; // varchar(20), default: 'multiple_choice'
  points?: number | null; // default: 1
  order_index: number; // default: 0
  explanation?: string | null; // text
  created_at?: Date | null; // timestamp, default: CURRENT_TIMESTAMP
  updated_at?: Date | null; // timestamp, default: CURRENT_TIMESTAMP
}

export interface ScormQuiz {
  id: string; // varchar(32)
  course_id: string; // varchar(32)
  title: string; // varchar(255)
  description?: string | null; // text
  instructions?: string | null; // text
  passing_score?: number | null; // default: 70
  max_attempts?: number | null; // default: 1
  time_limit?: number | null; // default: 0
  shuffle_questions?: boolean | null; // default: false
  show_correct_answers?: boolean | null; // default: true
  order_index: number; // default: 0
  created_at?: Date | null; // timestamp, default: CURRENT_TIMESTAMP
  updated_at?: Date | null; // timestamp, default: CURRENT_TIMESTAMP
}

export interface ScormRegistration {
  id: string; // varchar(32)
  student_id: string; // varchar(32)
  package_id: string; // varchar(32)
  attempt_number: number; // default: 1
  completion_status: CompletionStatus; // varchar(20), default: 'unknown'
  success_status: SuccessStatus; // varchar(20), default: 'unknown'
  total_time: number; // double precision, default: 0.0
  score_scaled?: number | null; // double precision
  global_objectives?: Record<string, any> | null; // jsonb
  learner_preferences?: Record<string, any> | null; // jsonb
  sequencing_state?: Record<string, any> | null; // jsonb
  last_accessed: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  created_at: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  updated_at: Date; // timestamp(6)
}

export interface SpeechAnalyzerItem {
  id: number;
  class_id?: number | null;
  sentence?: string | null; // text
}

export interface SpeechAttendance {
  studentid: string; // varchar(32)
  meetingid: string; // varchar(32)
  timein: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: number;
}

export interface SpeechDrill {
  practiceid: string; // varchar(32)
  drillfile: string; // text
  description?: string | null; // text, default: 'Default Description'
  audiofile: string; // text
  timestamp: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: string; // varchar(32)
}

export interface SpeechLabComputer {
  labid: number;
  name: string; // varchar(255)
  address: string; // varchar(255)
  timestamp: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: string; // varchar(32)
}

export interface SpeechLab {
  name: string; // varchar(255)
  id: number;
  timestamp: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  class_id: number; // default: 12
}

export interface SpeechLesson {
  moduleid: string; // varchar(32)
  description?: string | null; // text, default: 'Default Description'
  lessonfile: string; // text
  quizfile: string; // text
  lessontype: string; // varchar(100)
  timestamp: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: string; // varchar(32)
}

export interface SpeechModule {
  name: string; // varchar(255)
  timestamp: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: string; // varchar(32)
}

export interface SpeechPractice {
  name: string; // varchar(255)
  timestamp: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: string; // varchar(32)
}

export interface SpeechQuiz {
  lessonid: string; // varchar(32)
  studentid: string; // varchar(32)
  takenpoints: number; // real
  totalpoints: number; // real, default: 10
  timestamp: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: number;
}

export interface StudentAssessment {
  assessmentid: string; // varchar(32)
  studentid: string; // varchar(32)
  takenpoints: number; // real
  totalpoints: number; // real, default: 10
  timestamp: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: number;
  attempt_number: number; // default: 1
}

export interface StudentAssignment {
  assignmentid: number;
  studentid: string; // varchar(32)
  attachments: string; // varchar(255)
  comments?: string | null; // text
  grade?: string | null; // varchar(255)
  time: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: number;
  feedback?: string | null; // text
}

export interface StudentClass {
  studentid: string; // varchar(32)
  classid: number;
  pending: boolean; // default: false
  id: number;
}

export interface StudentPracticeAttempt {
  studentpracticeid: number;
  currentlevel: number; // real
  takenpoints: number; // real
  totalpoints: number; // real, default: 10
  timestamp: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: number;
}

export interface StudentPractice {
  studentid: string; // varchar(32)
  languageid: number;
  write: number; // real, default: 1
  read: number; // real, default: 1
  listen: number; // real, default: 1
  speak: number; // real, default: 1
  id: number;
}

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
  visibleid?: string | null; // varchar(24), default: 'Q-6431-304442'
  timeenrolled?: Date | null; // timestamp(6), default: CURRENT_TIMESTAMP
  lastseen?: Date | null; // timestamp(6), default: CURRENT_TIMESTAMP
  isSuspended: boolean; // default: false
  subscription?: string | null; // varchar(50), default: 'freetrial'
  organization_id?: string | null; // varchar(32)
  campus_id?: string | null; // varchar(32)
  department_id?: string | null; // varchar(32)
  school_id?: string | null; // varchar(32)
}

export interface SubscriptionLimit {
  id: number;
  plan_id: number;
  limit_type: string; // varchar(50)
  limit_value: number; // -1 for unlimited
  created_at?: Date | null; // timestamp, default: now()
}

export interface SubscriptionPlan {
  id: number;
  name: string; // varchar(100)
  description?: string | null; // text
  price: number; // numeric(10,2), default: 0
  billing_cycle: BillingCycle; // varchar(20), default: 'monthly'
  is_trial?: boolean | null; // default: false
  is_active?: boolean | null; // default: true
  created_at?: Date | null; // timestamp, default: now()
  updated_at?: Date | null; // timestamp, default: now()
}

export interface SurveyItem {
  surveyid: number;
  itemno: number;
  question: string; // varchar(255)
  type: string; // varchar(30)
  answer: string; // text
  options?: string | null; // text
  id: number;
}

export interface Survey {
  studentid: string; // varchar(32)
  courseid: string; // varchar(32)
  timestamp: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  id: number;
}

export interface TeacherEvaluation {
  id: string; // varchar(32)
  teacher_id: string; // varchar(32)
  student_id: string; // varchar(32)
  overall_rating: number;
  communication: number;
  knowledge: number;
  teaching_style: number;
  strengths?: string | null; // text
  improvements?: string | null; // text
  additional_feedback?: string | null; // text
  recommend: boolean; // default: true
  submitted_at: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  status: string; // varchar(30), default: 'submitted'
  admin_notes?: string | null; // text
  reviewed_by?: string | null; // varchar(32)
  reviewed_at?: Date | null; // timestamp(6)
}

export interface Teacher {
  id: string; // varchar(32)
  firstname: string; // varchar(50)
  lastname: string; // varchar(50)
  email?: string | null; // varchar(100)
  password: string; // varchar(255)
  job: string; // varchar(255)
  profile?: string | null; // varchar(255)
  esign?: string | null; // varchar(255)
  visibleid?: string | null; // varchar(24), default: 'Q-6431-304442'
  lastseen?: Date | null; // timestamp(6), default: CURRENT_TIMESTAMP
  subscription?: string | null; // varchar(50), default: 'freetrial'
  campus_id?: string | null; // varchar(32)
  department_id?: string | null; // varchar(32)
  school_id?: string | null; // varchar(32)
  organization_id?: string | null; // varchar(32)
}

export interface TopicPostReport {
  id: number;
  reportid: string; // varchar(32)
  post_id: number;
  reason_id: number;
  reporter_studentid?: string | null; // varchar(32)
  reporter_teacherid?: string | null; // varchar(32)
  description?: string | null; // text
  status: ReportStatus; // varchar(30), default: 'pending'
  priority: ReportPriority; // varchar(20), default: 'normal'
  reviewed_by?: string | null; // varchar(32)
  admin_notes?: string | null; // text
  resolution?: string | null; // varchar(50)
  reviewedAt?: Date | null; // timestamp(6)
  resolvedAt?: Date | null; // timestamp(6)
  createdat: Date; // timestamp(6), default: CURRENT_TIMESTAMP
}

export interface TopicPost {
  id: number;
  postid: string; // varchar(32)
  body: string; // text
  author_studentid?: string | null; // varchar(32)
  author_teacherid?: string | null; // varchar(32)
  createdat: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  threadid: number;
  updatedat: Date; // timestamp(6)
  isdeleted: boolean; // default: false
  isedited: boolean; // default: false
  parentpostid?: number | null;
}

export interface TopicThreadReport {
  id: number;
  reportid: string; // varchar(32)
  thread_id: number;
  reason_id: number;
  reporter_studentid?: string | null; // varchar(32)
  reporter_teacherid?: string | null; // varchar(32)
  description?: string | null; // text
  status: ReportStatus; // varchar(30), default: 'pending'
  priority: ReportPriority; // varchar(20), default: 'normal'
  reviewed_by?: string | null; // varchar(32)
  admin_notes?: string | null; // text
  resolution?: string | null; // varchar(50)
  reviewedAt?: Date | null; // timestamp(6)
  resolvedAt?: Date | null; // timestamp(6)
  createdat: Date; // timestamp(6), default: CURRENT_TIMESTAMP
}

export interface TopicThread {
  id: number;
  threadid: string; // varchar(32)
  title: string; // varchar(255)
  body?: string | null; // text
  createdat: Date; // timestamp(6), default: CURRENT_TIMESTAMP
  islocked: boolean; // default: false
  ispinned: boolean; // default: false
  updatedat: Date; // timestamp(6)
  topicid: string; // varchar(32)
}

export interface Topic {
  id: number;
  lessonid?: number | null;
  topicid: string; // varchar(32)
  title: string; // varchar(255)
  details?: string | null; // text
  order_index?: number | null; // default: 0
}

export interface UsageTracking {
  id: number;
  user_id: string; // varchar(32)
  user_type: UserType; // varchar(20)
  usage_type: string; // varchar(50)
  usage_count: number; // default: 0
  last_reset?: Date | null; // timestamp, default: now()
  created_at?: Date | null; // timestamp, default: now()
  updated_at?: Date | null; // timestamp, default: now()
}

export interface Verification {
  email: string; // varchar(255)
  token: string; // varchar(255)
  firstname?: string | null; // varchar(255)
  lastname?: string | null; // varchar(255)
  registration_type?: RegistrationType | null; // varchar(20), default: 'student'
}

export interface VideoTableContent {
  id: number;
  attachment_id: number;
  content_name: string; // varchar(255)
  start_timestamp: number;
  end_timestamp: number;
  description?: string | null; // text
  order_index?: number | null; // default: 0
  created_at?: Date | null; // timestamp(6), default: CURRENT_TIMESTAMP
  updated_at?: Date | null; // timestamp(6), default: CURRENT_TIMESTAMP
}

export interface WordSearch {
  id: number;
  search: string; // varchar(255)
  file?: string | null; // text
}

// ============================================================================
// FUNCTION RETURN TYPES
// ============================================================================

export interface UserLimitsAndUsage {
  limit_type: string;
  limit_value: number;
  current_usage: number;
  can_use: boolean;
}

// ============================================================================
// DATABASE HELPER TYPES
// ============================================================================

export type Timestamp = Date;
export type JsonValue = string | number | boolean | null | JsonObject | JsonArray;
export interface JsonObject {
  [key: string]: JsonValue;
}
export type JsonArray = JsonValue[];
