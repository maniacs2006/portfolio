import {
  clearCachedDriveAccessToken,
  DriveAuthExpiredError,
  getCachedDriveAccessToken,
} from './googleDriveService';

export interface DriveFormSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export type GoogleFormChoiceType = 'RADIO' | 'CHECKBOX' | 'DROP_DOWN';

export interface GoogleFormChoiceOption {
  value: string;
  isOther?: boolean;
}

export interface GoogleFormQuestion {
  questionId: string;
  required?: boolean;
  textQuestion?: {
    paragraph?: boolean;
  };
  choiceQuestion?: {
    type: GoogleFormChoiceType;
    options: GoogleFormChoiceOption[];
    shuffle?: boolean;
  };
  scaleQuestion?: {
    low?: number;
    high?: number;
    lowLabel?: string;
    highLabel?: string;
  };
  dateQuestion?: {
    includeTime?: boolean;
    includeYear?: boolean;
  };
  timeQuestion?: {
    duration?: boolean;
  };
}

export interface GoogleFormItem {
  itemId?: string;
  title?: string;
  description?: string;
  questionItem?: {
    question: GoogleFormQuestion;
  };
  questionGroupItem?: {
    questions: GoogleFormQuestion[];
  };
  pageBreakItem?: Record<string, unknown>;
  textItem?: Record<string, unknown>;
}

export interface GoogleForm {
  formId: string;
  info: {
    title: string;
    documentTitle?: string;
    description?: string;
  };
  responderUri?: string;
  linkedSheetId?: string;
  revisionId?: string;
  items?: GoogleFormItem[];
}

export interface GoogleFormAnswer {
  questionId: string;
  textAnswers?: {
    answers?: Array<{ value?: string }>;
  };
}

export interface GoogleFormResponse {
  responseId: string;
  createTime?: string;
  lastSubmittedTime?: string;
  respondentEmail?: string;
  answers?: Record<string, GoogleFormAnswer>;
}

export type NewQuestionType =
  | 'SHORT_ANSWER'
  | 'PARAGRAPH'
  | 'RADIO'
  | 'CHECKBOX'
  | 'DROP_DOWN';

export interface DraftQuestionInput {
  title: string;
  description?: string;
  type: NewQuestionType;
  required: boolean;
  options: string[];
}

const FORMS_API_BASE = 'https://forms.googleapis.com/v1/forms';
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';

export function extractGoogleFormId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/forms\/d\/(?:e\/)?([a-zA-Z0-9_-]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  return trimmed;
}

async function formsFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = getCachedDriveAccessToken();
  if (!token) {
    throw new DriveAuthExpiredError('Google Workspace is not connected yet.');
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(url, {
    ...init,
    headers,
  });

  if (response.status === 401) {
    clearCachedDriveAccessToken();
    throw new DriveAuthExpiredError('Your Google session expired. Please sign in again.');
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    let message = `Google Forms request failed (${response.status}).`;
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } };
      if (parsed.error?.message) {
        message = parsed.error.message;
      }
    } catch {
      if (text) message = text.slice(0, 220);
    }
    throw new Error(message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function listGoogleFormsFromDrive(pageSize = 30): Promise<DriveFormSummary[]> {
  const params = new URLSearchParams({
    pageSize: String(pageSize),
    q: "mimeType = 'application/vnd.google-apps.form' and trashed = false",
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,modifiedTime,webViewLink)',
  });

  const data = await formsFetch<{ files?: DriveFormSummary[] }>(
    `${DRIVE_FILES_API}?${params.toString()}`
  );
  return data.files || [];
}

export async function getGoogleForm(formId: string): Promise<GoogleForm> {
  const safeFormId = encodeURIComponent(extractGoogleFormId(formId));
  if (!safeFormId) {
    throw new Error('Enter a valid Google Form ID or URL.');
  }
  return formsFetch<GoogleForm>(`${FORMS_API_BASE}/${safeFormId}`);
}

export async function listGoogleFormResponses(formId: string): Promise<GoogleFormResponse[]> {
  const safeFormId = encodeURIComponent(extractGoogleFormId(formId));
  if (!safeFormId) {
    throw new Error('Enter a valid Google Form ID or URL.');
  }
  const data = await formsFetch<{ responses?: GoogleFormResponse[] }>(
    `${FORMS_API_BASE}/${safeFormId}/responses?pageSize=100`
  );
  return (data.responses || []).sort((a, b) => {
    const tA = new Date(a.lastSubmittedTime || a.createTime || 0).getTime();
    const tB = new Date(b.lastSubmittedTime || b.createTime || 0).getTime();
    return tB - tA;
  });
}

export async function createGoogleForm(
  title: string,
  documentTitle?: string
): Promise<GoogleForm> {
  const cleanTitle = title.trim();
  if (!cleanTitle) {
    throw new Error('Form title is required.');
  }
  return formsFetch<GoogleForm>(FORMS_API_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      info: {
        title: cleanTitle,
        documentTitle: (documentTitle || cleanTitle).trim(),
      },
    }),
  });
}

export async function batchUpdateGoogleForm(
  formId: string,
  requests: Array<Record<string, unknown>>
): Promise<GoogleForm> {
  const safeFormId = encodeURIComponent(extractGoogleFormId(formId));
  if (!safeFormId) {
    throw new Error('Form ID is missing.');
  }
  const data = await formsFetch<{ form?: GoogleForm }>(
    `${FORMS_API_BASE}/${safeFormId}:batchUpdate`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        includeFormInResponse: true,
        requests,
      }),
    }
  );
  if (data.form) {
    return data.form;
  }
  return getGoogleForm(formId);
}

export function buildCreateItemRequest(
  input: DraftQuestionInput,
  index: number
): Record<string, unknown> {
  const cleanTitle = input.title.trim();
  const cleanDescription = input.description?.trim();
  const question: Record<string, unknown> = {
    required: input.required,
  };

  if (input.type === 'SHORT_ANSWER') {
    question.textQuestion = { paragraph: false };
  } else if (input.type === 'PARAGRAPH') {
    question.textQuestion = { paragraph: true };
  } else {
    const cleanOptions = input.options
      .map((opt) => opt.trim())
      .filter((opt) => opt.length > 0);
    question.choiceQuestion = {
      type: input.type,
      options: (cleanOptions.length > 0 ? cleanOptions : ['Option 1']).map((value) => ({
        value,
      })),
      shuffle: false,
    };
  }

  const item: Record<string, unknown> = {
    title: cleanTitle,
    questionItem: {
      question,
    },
  };
  if (cleanDescription) {
    item.description = cleanDescription;
  }

  return {
    createItem: {
      item,
      location: { index },
    },
  };
}

export function formatQuestionTypeLabel(item: GoogleFormItem): string {
  const q = item.questionItem?.question;
  if (!q) {
    if (item.questionGroupItem) return 'Question Grid';
    if (item.pageBreakItem) return 'Section Break';
    return 'Section Note';
  }
  if (q.textQuestion) {
    return q.textQuestion.paragraph ? 'Paragraph' : 'Short Answer';
  }
  if (q.choiceQuestion) {
    if (q.choiceQuestion.type === 'CHECKBOX') return 'Checkboxes';
    if (q.choiceQuestion.type === 'DROP_DOWN') return 'Dropdown';
    return 'Multiple Choice';
  }
  if (q.scaleQuestion) return 'Linear Scale';
  if (q.dateQuestion) return 'Date';
  if (q.timeQuestion) return 'Time';
  return 'Question';
}

export function formatAnswerValue(answer?: GoogleFormAnswer): string {
  const values =
    answer?.textAnswers?.answers
      ?.map((entry) => entry.value?.trim() || '')
      .filter((val) => val.length > 0) || [];
  return values.length > 0 ? values.join(', ') : '—';
}
