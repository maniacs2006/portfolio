import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  ListChecks,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { DriveAuthExpiredError } from '../services/googleDriveService';
import {
  batchUpdateGoogleForm,
  buildCreateItemRequest,
  createGoogleForm,
  DraftQuestionInput,
  DriveFormSummary,
  extractGoogleFormId,
  formatAnswerValue,
  formatQuestionTypeLabel,
  getGoogleForm,
  GoogleForm,
  GoogleFormResponse,
  listGoogleFormResponses,
  listGoogleFormsFromDrive,
  NewQuestionType,
} from '../services/googleFormsService';
import GoogleSignInButton from './google-signin-button';

interface StudioFormsHubProps {
  driveConnected: boolean;
  connectingDrive: boolean;
  driveAuthError: string;
  onConnectWorkspace: () => Promise<void>;
  onSessionExpired: () => void;
}

type FormPresetKey = 'custom' | 'casting' | 'screening' | 'crew';
type FormSubTab = 'questions' | 'responses';

type PendingMutation =
  | {
      type: 'update-info';
      formId: string;
      nextTitle: string;
      nextDescription: string;
    }
  | {
      type: 'add-question';
      formId: string;
      draft: DraftQuestionInput;
      insertIndex: number;
    }
  | {
      type: 'delete-question';
      formId: string;
      itemIndex: number;
      questionTitle: string;
    };

interface PresetTemplate {
  label: string;
  defaultTitle: string;
  defaultDescription: string;
  questions: DraftQuestionInput[];
}

const PRESET_TEMPLATES: Record<FormPresetKey, PresetTemplate> = {
  custom: {
    label: 'Custom Blank Form',
    defaultTitle: '',
    defaultDescription: '',
    questions: [],
  },
  casting: {
    label: 'Casting & Audition Call',
    defaultTitle: 'Casting & Audition Call — Hussain Ahmad Studio',
    defaultDescription:
      'Submit actor availability, reel links, and role preferences for upcoming short film productions.',
    questions: [
      {
        title: 'Full Name & Stage Credit',
        type: 'SHORT_ANSWER',
        required: true,
        options: [],
      },
      {
        title: 'Role(s) You Are Auditioning For',
        type: 'CHECKBOX',
        required: true,
        options: ['Lead Role', 'Supporting Role', 'Voiceover / Narration', 'Ensemble'],
      },
      {
        title: 'Showreel / Self-Tape Link (YouTube, Vimeo, or Google Drive)',
        type: 'SHORT_ANSWER',
        required: true,
        options: [],
      },
      {
        title: 'City, Availability Window & Additional Notes',
        type: 'PARAGRAPH',
        required: false,
        options: [],
      },
    ],
  },
  screening: {
    label: 'Screening RSVP & Audience Feedback',
    defaultTitle: 'Screening RSVP & Audience Feedback',
    defaultDescription:
      'Confirm attendance for upcoming festival or private screenings and share post-screening notes.',
    questions: [
      {
        title: 'Attendee Name',
        type: 'SHORT_ANSWER',
        required: true,
        options: [],
      },
      {
        title: 'Will You Attend In Person?',
        type: 'RADIO',
        required: true,
        options: ['Yes, attending in person', 'Attending virtual screener', 'Unable to attend'],
      },
      {
        title: 'Which Film(s) Brought You Here?',
        type: 'SHORT_ANSWER',
        required: false,
        options: [],
      },
      {
        title: 'Screening Impressions / Q&A Questions',
        type: 'PARAGRAPH',
        required: false,
        options: [],
      },
    ],
  },
  crew: {
    label: 'Crew Call & Production Intake',
    defaultTitle: 'Crew Call & Department Availability',
    defaultDescription:
      'Production department intake form for cinematographers, sound recordists, editors, and assistants.',
    questions: [
      {
        title: 'Your Name & Portfolio Link',
        type: 'SHORT_ANSWER',
        required: true,
        options: [],
      },
      {
        title: 'Primary Department',
        type: 'DROP_DOWN',
        required: true,
        options: [
          'Camera & Lighting',
          'Sound Recording & Design',
          'Production Design / Art',
          'Editing & Color',
          'Production Assistant',
        ],
      },
      {
        title: 'Owned Gear & Recent Credits',
        type: 'PARAGRAPH',
        required: false,
        options: [],
      },
    ],
  },
};

function formatDateLabel(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatDateTimeLabel(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function StudioFormsHub({
  driveConnected,
  connectingDrive,
  driveAuthError,
  onConnectWorkspace,
  onSessionExpired,
}: StudioFormsHubProps) {
  const [driveForms, setDriveForms] = useState<DriveFormSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const [selectedForm, setSelectedForm] = useState<GoogleForm | null>(null);
  const [responses, setResponses] = useState<GoogleFormResponse[]>([]);
  const [loadingForm, setLoadingForm] = useState(false);
  const [loadingResponses, setLoadingResponses] = useState(false);

  const [subTab, setSubTab] = useState<FormSubTab>('questions');
  const [lookupInput, setLookupInput] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [formsError, setFormsError] = useState('');
  const [formsStatus, setFormsStatus] = useState('');

  // Create New Form Drawer
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createPreset, setCreatePreset] = useState<FormPresetKey>('casting');
  const [newFormTitle, setNewFormTitle] = useState(PRESET_TEMPLATES.casting.defaultTitle);
  const [newFormDescription, setNewFormDescription] = useState(
    PRESET_TEMPLATES.casting.defaultDescription
  );
  const [creatingForm, setCreatingForm] = useState(false);

  // Edit Existing Form Metadata
  const [editingInfo, setEditingInfo] = useState(false);
  const [infoTitleDraft, setInfoTitleDraft] = useState('');
  const [infoDescDraft, setInfoDescDraft] = useState('');

  // Add Question Panel
  const [showAddQuestion, setShowAddQuestion] = useState(false);
  const [questionTitleDraft, setQuestionTitleDraft] = useState('');
  const [questionTypeDraft, setQuestionTypeDraft] = useState<NewQuestionType>('SHORT_ANSWER');
  const [questionOptionsDraft, setQuestionOptionsDraft] = useState('Option 1, Option 2');
  const [questionRequiredDraft, setQuestionRequiredDraft] = useState(false);

  // Explicit Confirmation Modal for Mutations on Existing Forms
  const [pendingMutation, setPendingMutation] = useState<PendingMutation | null>(null);
  const [executingMutation, setExecutingMutation] = useState(false);

  const loadFormsList = useCallback(async () => {
    if (!driveConnected) return;
    setLoadingList(true);
    setFormsError('');
    try {
      const list = await listGoogleFormsFromDrive(30);
      setDriveForms(list);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onSessionExpired();
      } else {
        setFormsError(
          err instanceof Error ? err.message : 'Unable to list Google Forms from Drive.'
        );
      }
    } finally {
      setLoadingList(false);
    }
  }, [driveConnected, onSessionExpired]);

  useEffect(() => {
    void loadFormsList();
  }, [loadFormsList]);

  useEffect(() => {
    if (!pendingMutation) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !executingMutation) {
        e.preventDefault();
        e.stopPropagation();
        setPendingMutation(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [pendingMutation, executingMutation]);

  const loadFormDetails = useCallback(
    async (formId: string) => {
      setLoadingForm(true);
      setLoadingResponses(true);
      setFormsError('');
      setEditingInfo(false);
      setShowAddQuestion(false);
      try {
        const [formDoc, responseList] = await Promise.all([
          getGoogleForm(formId),
          listGoogleFormResponses(formId),
        ]);
        setSelectedForm(formDoc);
        setInfoTitleDraft(formDoc.info?.title || '');
        setInfoDescDraft(formDoc.info?.description || '');
        setResponses(responseList);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          onSessionExpired();
        } else {
          setFormsError(
            err instanceof Error ? err.message : 'Unable to open Google Form details.'
          );
        }
      } finally {
        setLoadingForm(false);
        setLoadingResponses(false);
      }
    },
    [onSessionExpired]
  );

  const handleRefreshResponses = async () => {
    if (!selectedForm) return;
    setLoadingResponses(true);
    setFormsError('');
    try {
      const responseList = await listGoogleFormResponses(selectedForm.formId);
      setResponses(responseList);
      setFormsStatus(`Loaded ${responseList.length} response(s) from Google Forms.`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onSessionExpired();
      } else {
        setFormsError(err instanceof Error ? err.message : 'Unable to refresh form responses.');
      }
    } finally {
      setLoadingResponses(false);
    }
  };

  const handleLookupByInput = async (e: FormEvent) => {
    e.preventDefault();
    const extracted = extractGoogleFormId(lookupInput);
    if (!extracted) {
      setFormsError('Enter a Google Form ID or docs.google.com/forms/d/... URL.');
      return;
    }
    await loadFormDetails(extracted);
  };

  const handlePresetChange = (preset: FormPresetKey) => {
    setCreatePreset(preset);
    if (preset !== 'custom') {
      setNewFormTitle(PRESET_TEMPLATES[preset].defaultTitle);
      setNewFormDescription(PRESET_TEMPLATES[preset].defaultDescription);
    } else {
      setNewFormTitle('');
      setNewFormDescription('');
    }
  };

  const handleCreateFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = newFormTitle.trim();
    if (!cleanTitle) return;

    setCreatingForm(true);
    setFormsError('');
    setFormsStatus('');
    try {
      const created = await createGoogleForm(cleanTitle, cleanTitle);
      const template = PRESET_TEMPLATES[createPreset];
      const batchRequests: Array<Record<string, unknown>> = [];

      const cleanDesc = newFormDescription.trim();
      if (cleanDesc) {
        batchRequests.push({
          updateFormInfo: {
            info: {
              title: cleanTitle,
              description: cleanDesc,
            },
            updateMask: 'title,description',
          },
        });
      }

      template.questions.forEach((q, index) => {
        batchRequests.push(buildCreateItemRequest(q, index));
      });

      const finalForm =
        batchRequests.length > 0
          ? await batchUpdateGoogleForm(created.formId, batchRequests)
          : created;

      setSelectedForm(finalForm);
      setInfoTitleDraft(finalForm.info?.title || cleanTitle);
      setInfoDescDraft(finalForm.info?.description || cleanDesc);
      setResponses([]);
      setSubTab('questions');
      setShowCreateForm(false);
      setFormsStatus(`Created Google Form "${finalForm.info?.title || cleanTitle}".`);
      await loadFormsList();
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onSessionExpired();
      } else {
        setFormsError(err instanceof Error ? err.message : 'Unable to create Google Form.');
      }
    } finally {
      setCreatingForm(false);
    }
  };

  const handleQueueInfoUpdate = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedForm) return;
    const cleanTitle = infoTitleDraft.trim();
    if (!cleanTitle) {
      setFormsError('Form title cannot be empty.');
      return;
    }
    setPendingMutation({
      type: 'update-info',
      formId: selectedForm.formId,
      nextTitle: cleanTitle,
      nextDescription: infoDescDraft.trim(),
    });
  };

  const handleQueueAddQuestion = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedForm) return;
    const cleanTitle = questionTitleDraft.trim();
    if (!cleanTitle) {
      setFormsError('Enter a question prompt before adding.');
      return;
    }
    const isChoice =
      questionTypeDraft === 'RADIO' ||
      questionTypeDraft === 'CHECKBOX' ||
      questionTypeDraft === 'DROP_DOWN';
    const parsedOptions = isChoice
      ? questionOptionsDraft
          .split(',')
          .map((opt) => opt.trim())
          .filter((opt) => opt.length > 0)
      : [];

    if (isChoice && parsedOptions.length === 0) {
      setFormsError('Provide at least one comma-separated option for choice questions.');
      return;
    }

    setPendingMutation({
      type: 'add-question',
      formId: selectedForm.formId,
      insertIndex: selectedForm.items?.length || 0,
      draft: {
        title: cleanTitle,
        type: questionTypeDraft,
        required: questionRequiredDraft,
        options: parsedOptions,
      },
    });
  };

  const handleExecuteMutation = async () => {
    if (!pendingMutation) return;
    setExecutingMutation(true);
    setFormsError('');
    setFormsStatus('');
    try {
      let updatedForm: GoogleForm;
      if (pendingMutation.type === 'update-info') {
        updatedForm = await batchUpdateGoogleForm(pendingMutation.formId, [
          {
            updateFormInfo: {
              info: {
                title: pendingMutation.nextTitle,
                description: pendingMutation.nextDescription,
              },
              updateMask: 'title,description',
            },
          },
        ]);
        setEditingInfo(false);
        setFormsStatus(`Updated title & description on "${updatedForm.info?.title}".`);
      } else if (pendingMutation.type === 'add-question') {
        updatedForm = await batchUpdateGoogleForm(pendingMutation.formId, [
          buildCreateItemRequest(pendingMutation.draft, pendingMutation.insertIndex),
        ]);
        setQuestionTitleDraft('');
        setQuestionRequiredDraft(false);
        setShowAddQuestion(false);
        setFormsStatus(`Added question "${pendingMutation.draft.title}" to Google Form.`);
      } else {
        updatedForm = await batchUpdateGoogleForm(pendingMutation.formId, [
          {
            deleteItem: {
              location: { index: pendingMutation.itemIndex },
            },
          },
        ]);
        setFormsStatus(`Removed question "${pendingMutation.questionTitle}" from Google Form.`);
      }

      setSelectedForm(updatedForm);
      setInfoTitleDraft(updatedForm.info?.title || '');
      setInfoDescDraft(updatedForm.info?.description || '');
      setPendingMutation(null);
      await loadFormsList();
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        setPendingMutation(null);
        onSessionExpired();
      } else {
        setFormsError(err instanceof Error ? err.message : 'Google Forms update failed.');
      }
    } finally {
      setExecutingMutation(false);
    }
  };

  const questionLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of selectedForm?.items || []) {
      const q = item.questionItem?.question;
      if (q?.questionId) {
        map.set(q.questionId, item.title || 'Untitled Question');
      }
      for (const nestedQ of item.questionGroupItem?.questions || []) {
        if (nestedQ.questionId) {
          map.set(nestedQ.questionId, item.title || 'Grouped Question');
        }
      }
    }
    return map;
  }, [selectedForm]);

  const handleCopyResponderUrl = async () => {
    const url = selectedForm?.responderUri;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      setFormsError('Clipboard permission denied. Use the Open Live Form link instead.');
    }
  };

  const handleExportResponsesCsv = () => {
    if (!selectedForm || responses.length === 0) return;
    const questionEntries = Array.from(questionLookup.entries());
    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;

    const headers = [
      'response_id',
      'submitted_at',
      'respondent_email',
      ...questionEntries.map(([, title]) => title),
    ];

    const rows = [headers.map(escapeCsv).join(',')];
    for (const resp of responses) {
      const row = [
        resp.responseId,
        resp.lastSubmittedTime || resp.createTime || '',
        resp.respondentEmail || '',
        ...questionEntries.map(([qId]) => formatAnswerValue(resp.answers?.[qId])),
      ];
      rows.push(row.map(escapeCsv).join(','));
    }

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(selectedForm.info?.title || 'form-responses')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}-responses.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!driveConnected) {
    return (
      <div className="bg-[#151518] border border-ink-faint p-6 sm:p-8 max-w-2xl space-y-5">
        <div>
          <span className="font-mono text-[0.65rem] uppercase tracking-[0.16em] text-accent block mb-2">
            Google Forms Integration
          </span>
          <h2 className="font-display text-2xl uppercase tracking-tight text-ink mb-2">
            Connect Casting &amp; Screening Forms
          </h2>
          <p className="text-sm text-ink-dim leading-relaxed">
            Sign in with your Google Workspace account to create casting calls, crew intake questionnaires, and screening RSVP forms directly in Google Forms, inspect live submissions, and export response CSVs. Access tokens stay strictly in memory for your current session.
          </p>
        </div>

        <GoogleSignInButton
          onClick={() => void onConnectWorkspace()}
          disabled={connectingDrive}
          label={connectingDrive ? 'Connecting Google Workspace...' : 'Sign in with Google'}
        />

        {driveAuthError && (
          <p className="font-mono text-xs text-accent" role="alert">
            {driveAuthError}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="bg-[#151518] border border-ink-faint p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <form onSubmit={(e) => void handleLookupByInput(e)} className="flex-1 flex flex-col sm:flex-row gap-2.5 max-w-2xl">
            <div className="relative flex-1 min-w-0">
              <Search
                size={14}
                className="text-ink-dim absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                placeholder="Paste Google Form URL or Form ID..."
                aria-label="Open Google Form by URL or ID"
                className="w-full bg-[#0c0c0e] border border-ink-faint pl-9 pr-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
              />
            </div>
            <button
              type="submit"
              disabled={loadingForm}
              className="min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              Load Form
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowCreateForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 size={14} aria-hidden="true" />
              <span>{showCreateForm ? 'Close Builder' : 'New Google Form'}</span>
            </button>

            <button
              type="button"
              onClick={() => void loadFormsList()}
              disabled={loadingList}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw size={13} className={loadingList ? 'animate-spin' : ''} aria-hidden="true" />
              <span>Refresh List</span>
            </button>
          </div>
        </div>

        {/* Inline Form Creation Builder */}
        {showCreateForm && (
          <form
            onSubmit={(e) => void handleCreateFormSubmit(e)}
            className="pt-4 border-t border-ink-faint space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent">
                Create New Google Form
              </span>
              <span className="font-mono text-[0.65rem] text-ink-dim">
                Select a filmmaker preset or start blank
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {(Object.keys(PRESET_TEMPLATES) as FormPresetKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handlePresetChange(key)}
                  className={`min-h-[40px] px-3 py-2 text-left font-mono text-[0.68rem] uppercase tracking-[0.08em] border transition-colors cursor-pointer ${
                    createPreset === key
                      ? 'bg-ink text-bg border-ink'
                      : 'bg-[#0c0c0e] border-ink-faint text-ink-dim hover:text-ink'
                  }`}
                >
                  {PRESET_TEMPLATES[key].label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                  Form Title
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={newFormTitle}
                  onChange={(e) => setNewFormTitle(e.target.value)}
                  placeholder="Casting Call — Upcoming Short Film"
                  className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                />
              </div>
              <div>
                <label className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim block mb-1.5">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={newFormDescription}
                  onChange={(e) => setNewFormDescription(e.target.value)}
                  placeholder="Instructions for cast, crew, or screening guests"
                  className="w-full bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="min-h-[38px] px-4 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingForm}
                className="min-h-[38px] px-5 py-1.5 font-mono text-xs uppercase tracking-[0.1em] bg-accent text-ink hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {creatingForm ? 'Creating Form...' : 'Create in Google Forms'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Feedback Alerts */}
      {formsError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 p-4 bg-[#151518] border border-accent/60 font-mono text-xs text-accent"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={15} className="shrink-0" />
            <span className="break-words">{formsError}</span>
          </div>
          <button
            type="button"
            onClick={() => setFormsError('')}
            className="p-1 text-ink-dim hover:text-ink cursor-pointer shrink-0"
            aria-label="Dismiss error"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {formsStatus && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 p-4 bg-[#151518] border border-ink/30 font-mono text-xs text-ink"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 size={15} className="shrink-0 text-accent" />
            <span className="break-words">{formsStatus}</span>
          </div>
          <button
            type="button"
            onClick={() => setFormsStatus('')}
            className="p-1 text-ink-dim hover:text-ink cursor-pointer shrink-0"
            aria-label="Dismiss status"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Split Workspace: Drive Forms List + Selected Form Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List */}
        <div className="lg:col-span-4 bg-[#151518] border border-ink-faint overflow-hidden min-w-0">
          <div className="px-4 py-3 border-b border-ink-faint flex items-center justify-between font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
            <span>Your Google Forms</span>
            <span className="tabular-nums">{driveForms.length} forms</span>
          </div>

          {loadingList ? (
            <div className="p-6 font-mono text-xs text-ink-dim">
              Loading Google Forms from Drive...
            </div>
          ) : driveForms.length === 0 ? (
            <div className="p-6 font-mono text-xs text-ink-dim leading-relaxed">
              No Google Forms found in your Drive yet. Click &ldquo;New Google Form&rdquo; above to create one.
            </div>
          ) : (
            <div className="divide-y divide-ink-faint/80 max-h-[560px] overflow-y-auto">
              {driveForms.map((item) => {
                const isActive = selectedForm?.formId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void loadFormDetails(item.id)}
                    className={`w-full px-4 py-3.5 text-left flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                      isActive ? 'bg-[#1d1d22]' : 'hover:bg-[#19191e]'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <ClipboardList
                        size={16}
                        className={`mt-0.5 shrink-0 ${isActive ? 'text-accent' : 'text-ink-dim'}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="block text-sm text-ink font-medium break-words">
                          {item.name}
                        </span>
                        <span className="block font-mono text-[0.65rem] text-ink-dim tabular-nums mt-0.5">
                          Modified {formatDateLabel(item.modifiedTime)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Inspector */}
        <div className="lg:col-span-8 bg-[#151518] border border-ink-faint p-5 sm:p-6 space-y-6 min-w-0">
          {loadingForm ? (
            <p className="font-mono text-xs text-ink-dim py-10">
              Loading form structure and responses...
            </p>
          ) : !selectedForm ? (
            <div className="py-12 space-y-2">
              <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent block">
                Forms Inspector
              </span>
              <p className="text-sm text-ink-dim leading-relaxed max-w-xl">
                Select any Google Form on the left, paste a Google Form link above, or create a new casting call, screening RSVP, or crew intake form to edit questions and monitor live responses.
              </p>
            </div>
          ) : (
            <>
              {/* Form Header & Actions */}
              <div className="pb-5 border-b border-ink-faint space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent block">
                      Google Form · {selectedForm.formId}
                    </span>
                    <h3 className="font-display text-xl sm:text-2xl uppercase text-ink break-words">
                      {selectedForm.info?.title || 'Untitled Form'}
                    </h3>
                    {selectedForm.info?.description && (
                      <p className="text-sm text-ink-dim leading-relaxed break-words">
                        {selectedForm.info.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {selectedForm.responderUri && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleCopyResponderUrl()}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {copiedUrl ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedUrl ? 'Copied' : 'Copy Link'}</span>
                        </button>
                        <a
                          href={selectedForm.responderUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors whitespace-nowrap"
                        >
                          <span>Open Form</span>
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                      </>
                    )}
                  </div>
                </div>

                {/* Form Sub-navigation & Metadata Edit Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2" role="tablist" aria-label="Form view mode">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={subTab === 'questions'}
                      onClick={() => setSubTab('questions')}
                      className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 font-mono text-[0.68rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                        subTab === 'questions'
                          ? 'bg-ink text-bg border-ink'
                          : 'border-ink-faint text-ink-dim hover:text-ink'
                      }`}
                    >
                      <ListChecks size={13} aria-hidden="true" />
                      <span className="tabular-nums">
                        Questions ({selectedForm.items?.length || 0})
                      </span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={subTab === 'responses'}
                      onClick={() => setSubTab('responses')}
                      className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 font-mono text-[0.68rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                        subTab === 'responses'
                          ? 'bg-ink text-bg border-ink'
                          : 'border-ink-faint text-ink-dim hover:text-ink'
                      }`}
                    >
                      <ClipboardList size={13} aria-hidden="true" />
                      <span className="tabular-nums">Responses ({responses.length})</span>
                    </button>
                  </div>

                  {subTab === 'questions' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setInfoTitleDraft(selectedForm.info?.title || '');
                          setInfoDescDraft(selectedForm.info?.description || '');
                          setEditingInfo((prev) => !prev);
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Pencil size={12} aria-hidden="true" />
                        <span>Edit Header</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowAddQuestion((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-accent/60 text-accent hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Plus size={12} aria-hidden="true" />
                        <span>Add Question</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Edit Form Header Subpanel */}
              {editingInfo && subTab === 'questions' && (
                <form
                  onSubmit={handleQueueInfoUpdate}
                  className="bg-[#0c0c0e] border border-ink-faint p-4 space-y-3"
                >
                  <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent block">
                    Update Form Title &amp; Description
                  </span>
                  <input
                    type="text"
                    required
                    value={infoTitleDraft}
                    onChange={(e) => setInfoTitleDraft(e.target.value)}
                    placeholder="Form Title"
                    className="w-full bg-[#151518] border border-ink-faint px-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                  />
                  <textarea
                    rows={2}
                    value={infoDescDraft}
                    onChange={(e) => setInfoDescDraft(e.target.value)}
                    placeholder="Form description"
                    className="w-full bg-[#151518] border border-ink-faint px-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingInfo(false)}
                      className="min-h-[34px] px-3 py-1 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="min-h-[34px] px-3.5 py-1 font-mono text-[0.65rem] uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Review Changes
                    </button>
                  </div>
                </form>
              )}

              {/* Add Question Subpanel */}
              {showAddQuestion && subTab === 'questions' && (
                <form
                  onSubmit={handleQueueAddQuestion}
                  className="bg-[#0c0c0e] border border-ink-faint p-4 space-y-4"
                >
                  <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent block">
                    Append New Question
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim block mb-1">
                        Question Prompt
                      </label>
                      <input
                        type="text"
                        required
                        value={questionTitleDraft}
                        onChange={(e) => setQuestionTitleDraft(e.target.value)}
                        placeholder="e.g. Link to your acting reel"
                        className="w-full bg-[#151518] border border-ink-faint px-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                      />
                    </div>
                    <div>
                      <label className="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim block mb-1">
                        Field Type
                      </label>
                      <select
                        value={questionTypeDraft}
                        onChange={(e) =>
                          setQuestionTypeDraft(e.target.value as NewQuestionType)
                        }
                        className="w-full bg-[#151518] border border-ink-faint px-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                      >
                        <option value="SHORT_ANSWER">Short Answer</option>
                        <option value="PARAGRAPH">Paragraph</option>
                        <option value="RADIO">Multiple Choice</option>
                        <option value="CHECKBOX">Checkboxes</option>
                        <option value="DROP_DOWN">Dropdown</option>
                      </select>
                    </div>
                  </div>

                  {(questionTypeDraft === 'RADIO' ||
                    questionTypeDraft === 'CHECKBOX' ||
                    questionTypeDraft === 'DROP_DOWN') && (
                    <div>
                      <label className="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim block mb-1">
                        Options (Comma-Separated)
                      </label>
                      <input
                        type="text"
                        value={questionOptionsDraft}
                        onChange={(e) => setQuestionOptionsDraft(e.target.value)}
                        placeholder="Yes, No, Maybe"
                        className="w-full bg-[#151518] border border-ink-faint px-3 py-2 font-mono text-xs text-ink focus:outline-none focus:border-ink"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 font-mono text-xs text-ink cursor-pointer">
                      <input
                        type="checkbox"
                        checked={questionRequiredDraft}
                        onChange={(e) => setQuestionRequiredDraft(e.target.checked)}
                      />
                      <span>Required Field</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddQuestion(false)}
                        className="min-h-[34px] px-3 py-1 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="min-h-[34px] px-4 py-1 font-mono text-[0.65rem] uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Review Question
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Sub-tab 1: Questions List */}
              {subTab === 'questions' && (
                <div className="space-y-3">
                  {!selectedForm.items || selectedForm.items.length === 0 ? (
                    <p className="font-mono text-xs text-ink-dim py-6 border border-ink-faint/70 px-4 bg-[#0c0c0e]">
                      This Google Form has no questions yet. Click &ldquo;Add Question&rdquo; above to add fields.
                    </p>
                  ) : (
                    <div className="divide-y divide-ink-faint border border-ink-faint bg-[#0c0c0e]">
                      {selectedForm.items.map((item, idx) => {
                        const isRequired = Boolean(item.questionItem?.question?.required);
                        const choices = item.questionItem?.question?.choiceQuestion?.options;
                        return (
                          <div
                            key={item.itemId || idx}
                            className="p-4 flex items-start justify-between gap-4"
                          >
                            <div className="min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2 font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums">
                                <span className="text-accent">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                <span>·</span>
                                <span>{formatQuestionTypeLabel(item)}</span>
                                {isRequired && (
                                  <>
                                    <span>·</span>
                                    <span className="text-ink">Required</span>
                                  </>
                                )}
                              </div>
                              <p className="text-sm text-ink font-medium break-words">
                                {item.title || 'Untitled Question'}
                              </p>
                              {choices && choices.length > 0 && (
                                <p className="font-mono text-[0.68rem] text-ink-dim break-words">
                                  Options: {choices.map((c) => c.value).join(' · ')}
                                </p>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setPendingMutation({
                                  type: 'delete-question',
                                  formId: selectedForm.formId,
                                  itemIndex: idx,
                                  questionTitle: item.title || `Item #${idx + 1}`,
                                })
                              }
                              className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center border border-ink-faint text-ink-dim hover:text-accent hover:border-accent transition-colors cursor-pointer shrink-0"
                              aria-label={`Delete question ${item.title || idx + 1}`}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Sub-tab 2: Responses */}
              {subTab === 'responses' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-mono text-xs text-ink-dim tabular-nums">
                      {responses.length} submission{responses.length === 1 ? '' : 's'} recorded
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRefreshResponses()}
                        disabled={loadingResponses}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <RefreshCw
                          size={12}
                          className={loadingResponses ? 'animate-spin' : ''}
                          aria-hidden="true"
                        />
                        <span>Refresh</span>
                      </button>
                      {responses.length > 0 && (
                        <button
                          type="button"
                          onClick={handleExportResponsesCsv}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] border border-ink text-ink hover:bg-ink hover:text-bg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Download size={12} aria-hidden="true" />
                          <span>Export CSV</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {loadingResponses ? (
                    <p className="font-mono text-xs text-ink-dim py-6">Loading responses...</p>
                  ) : responses.length === 0 ? (
                    <div className="p-6 border border-ink-faint bg-[#0c0c0e] font-mono text-xs text-ink-dim">
                      No submissions received on this form yet. Share the form link using &ldquo;Copy Link&rdquo; or &ldquo;Open Form&rdquo; above.
                    </div>
                  ) : (
                    <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                      {responses.map((resp, idx) => {
                        const answerEntries = Object.entries(resp.answers || {});
                        return (
                          <div
                            key={resp.responseId}
                            className="bg-[#0c0c0e] border border-ink-faint p-4 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-ink-faint/70 font-mono text-[0.65rem] text-ink-dim tabular-nums">
                              <span className="text-accent uppercase tracking-[0.1em]">
                                Submission #{responses.length - idx}
                              </span>
                              <span>
                                {resp.respondentEmail ? `${resp.respondentEmail} · ` : ''}
                                {formatDateTimeLabel(resp.lastSubmittedTime || resp.createTime)}
                              </span>
                            </div>

                            {answerEntries.length === 0 ? (
                              <p className="font-mono text-xs text-ink-dim">
                                Empty response payload.
                              </p>
                            ) : (
                              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                                {answerEntries.map(([qId, ans]) => (
                                  <div key={qId} className="min-w-0">
                                    <dt className="font-mono text-[0.62rem] uppercase tracking-[0.1em] text-ink-dim mb-0.5 break-words">
                                      {questionLookup.get(qId) || `Question ${qId}`}
                                    </dt>
                                    <dd className="text-xs sm:text-sm text-ink break-words leading-relaxed">
                                      {formatAnswerValue(ans)}
                                    </dd>
                                  </div>
                                ))}
                              </dl>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Modal Before Executing Existing Form Mutations */}
      {pendingMutation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="forms-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c0c0e]/90 backdrop-blur-sm p-4"
        >
          <div className="bg-[#151518] border border-ink-faint w-full max-w-md p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent block mb-1">
                  Confirm Google Forms Update
                </span>
                <h3 id="forms-confirm-title" className="font-display text-lg uppercase text-ink">
                  {pendingMutation.type === 'update-info' && 'Update Form Header?'}
                  {pendingMutation.type === 'add-question' && 'Add Question to Live Form?'}
                  {pendingMutation.type === 'delete-question' && 'Delete Question from Form?'}
                </h3>
              </div>
              <button
                type="button"
                disabled={executingMutation}
                onClick={() => setPendingMutation(null)}
                className="text-ink-dim hover:text-ink p-1 cursor-pointer"
                aria-label="Cancel update"
              >
                <X size={16} />
              </button>
            </div>

            <div className="text-sm text-ink-dim leading-relaxed space-y-2">
              {pendingMutation.type === 'update-info' && (
                <p>
                  Update the live Google Form title to{' '}
                  <span className="text-ink">&ldquo;{pendingMutation.nextTitle}&rdquo;</span> and apply your updated description?
                </p>
              )}
              {pendingMutation.type === 'add-question' && (
                <p>
                  Append question{' '}
                  <span className="text-ink">&ldquo;{pendingMutation.draft.title}&rdquo;</span> to the live Google Form?
                </p>
              )}
              {pendingMutation.type === 'delete-question' && (
                <p className="text-ink">
                  Remove &ldquo;{pendingMutation.questionTitle}&rdquo; from this live Google Form? Existing responses tied to this question may no longer map to an active field.
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-ink-faint">
              <button
                type="button"
                disabled={executingMutation}
                onClick={() => setPendingMutation(null)}
                className="min-h-[38px] px-4 py-1.5 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={executingMutation}
                onClick={() => void handleExecuteMutation()}
                className={`min-h-[38px] px-4 py-1.5 font-mono text-xs uppercase tracking-[0.1em] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                  pendingMutation.type === 'delete-question'
                    ? 'bg-accent text-ink hover:opacity-90'
                    : 'bg-ink text-bg hover:bg-accent hover:text-ink'
                }`}
              >
                {executingMutation ? 'Applying...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
