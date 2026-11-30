export type Curriculum = "kurikulum merdeka" | "kurikulum K13" | "kurikulum berbasis cinta" | "hybrid";
export type Difficulty = "mudah" | "sedang" | "sulit";
export type CognitiveLevel = "c1" | "c2" | "c3" | "c4" | "c5" | "c6";
export type QuestionType = 
  | "pilihan ganda" 
  | "benar/ salah" 
  | "mengurutkan" 
  | "pilihan ganda kompleks" 
  | "menjodohkan" 
  | "lebih dari satu pilihan" 
  | "isian singkat" 
  | "uraian/ esai";

export type GeminiPlan = "free" | "paid";
export type GeminiModelId =
  | "gemini-4-hydrogen"
  | "gemini-3.1-flash-lite"
  | "gemini-4-neon"
  | "gemini-4-argon"
  | "gemini-4-carbon";

export interface KopHeaderConfig {
  institutionName?: string;
  schoolAddress?: string;
  examTitle?: string;
  academicYear?: string;
  examDuration?: string;
  leftLogo?: string;
  rightLogo?: string;
  showStudentIdentity?: boolean;
  studentIdentityDefaults?: {
    namaLengkap?: string;
    nisn?: string;
    kelas?: string;
    nilai?: string;
  };
}

export interface QuestionConfig {
  type: QuestionType;
  count: number;
}

export interface ExamInput {
  curriculum: Curriculum;
  examDate?: string;
  teacherName?: string;
  schoolName: string;
  schoolLevel: string;
  className: string;
  phase: string;
  subject: string;
  topic: string;
  referenceType: "none" | "pdf" | "text";
  referenceContent: string;
  questionConfigs: QuestionConfig[];
  difficulty: {
    mudah: number;
    sedang: number;
    sulit: number;
  };
  cognitiveLevels: CognitiveLevel[];
  kopHeader?: KopHeaderConfig;
  aiConfig?: {
    plan: GeminiPlan;
    model: GeminiModelId;
  };
}

export interface Question {
  id: string;
  type: QuestionType;
  text: string;
  options?: string[];
  correctAnswer: string;
  explanation?: string;
  image?: string;
  cognitiveLevel: CognitiveLevel;
  difficulty: Difficulty;
}

export interface KisiKisi {
  no: number;
  kompetensiDasar: string;
  materi: string;
  indikatorSoal: string;
  levelKognitif: string;
  bentukSoal: string;
  nomorSoal: number;
}

export interface Rubrik {
  noSoal: number;
  aspek: string;
  kriteria: string;
  skor: number;
}

export interface KartuSoal {
  kompetensiDasar: string;
  materi: string;
  indikatorSoal: string;
  levelKognitif: string;
  soal: string;
  kunciJawaban: string;
}

export interface ExamResult {
  id: string;
  timestamp: number;
  input: ExamInput;
  questions: Question[];
  kisiKisi: KisiKisi[];
  rubrik: Rubrik[];
  kartuSoal: KartuSoal[];
  kunciJawaban: { no: number; jawaban: string; penjelasan?: string }[];
  aiMeta?: {
    plan: GeminiPlan;
    model: GeminiModelId;
  };
}
