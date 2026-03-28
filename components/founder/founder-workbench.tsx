"use client";

import { Sparkles } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { normalizeWorkflowResponse, type WorkflowQuestion } from "@/lib/founder-workflow";
import { FounderChatScreen } from "./chat-screen";
import { FounderComposer } from "./composer";
import { FounderLoadingPreview } from "./loading-preview";
import { FounderSidebar } from "./sidebar";
import { FounderSpreadsheetPanel } from "./spreadsheet-panel";
import type { FounderMessage, SheetData } from "./types";

const BACKEND_BASE_URL =
  process.env.NEXT_PUBLIC_BACKEND_BASE_URL ?? "http://127.0.0.1:8000";
const QUALIFY_START_ENDPOINT =
  process.env.NEXT_PUBLIC_QUALIFY_START_ENDPOINT ?? "/workflow/start";
const QUALIFY_ANSWER_ENDPOINT =
  process.env.NEXT_PUBLIC_QUALIFY_ANSWER_ENDPOINT ?? "/workflow/answer";
const FIND_LEADS_ENDPOINT =
  process.env.NEXT_PUBLIC_FIND_LEADS_ENDPOINT ?? "/api/find-leads";

const EMPTY_COLUMN_COUNT = 6;
const EMPTY_ROW_COUNT = 18;

type FlowStage = "intake" | "qualifying" | "researching" | "results";
type IntakeStep = "product" | "ideal-customer" | "done";

type RankedLead = {
  company_name: string;
  website: string | null;
  industry: string | null;
  company_size: string | null;
  location: string | null;
  contact_person: string | null;
  contact_title: string | null;
  email: string | null;
  linkedin_url: string | null;
  score: number;
  match_reasons: string[];
  rank: number;
};

type FindLeadsResponse = {
  structured_icp: Record<string, unknown>;
  search_urls: string[];
  leads: RankedLead[];
};

type PipelineEvent = {
  type: "status" | "result" | "error";
  step?: string;
  message?: string;
  data?: unknown;
};

let idCounter = 0;

function createId(prefix: string) {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

function leadsToSheetData(leads: RankedLead[]): SheetData {
  const rows: Record<string, string>[] = leads.map((lead) => ({
    "Company Name": lead.company_name,
    Website: lead.website ?? "",
    Industry: lead.industry ?? "",
    "Company Size": lead.company_size ?? "",
    Location: lead.location ?? "",
    "Contact Person": lead.contact_person ?? "",
    "Contact Title": lead.contact_title ?? "",
    Email: lead.email ?? "",
    "LinkedIn URL": lead.linkedin_url ?? "",
    Score: lead.score.toFixed(2),
    Rank: String(lead.rank),
    "Match Reasons": lead.match_reasons.join(" | "),
  }));

  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  const dataRows = rows.map((row) => headers.map((header) => row[header] ?? ""));
  return { headers, rows: dataRows };
}

function composeRawIcp(
  idealCustomer: string,
  businessDescription: string,
  answeredQuestions: Array<{ prompt: string; answer: string }>
) {
  const qaBlock =
    answeredQuestions.length > 0
      ? answeredQuestions
          .map((item) => `Q: ${item.prompt}\nA: ${item.answer}`)
          .join("\n\n")
      : "";

  return [
    `Ideal customer: ${idealCustomer}`,
    `Business description: ${businessDescription}`,
    qaBlock ? `Qualification answers:\n${qaBlock}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function FounderWorkbench() {
  const [stage, setStage] = useState<FlowStage>("intake");
  const [intakeStep, setIntakeStep] = useState<IntakeStep>("product");
  const [messages, setMessages] = useState<FounderMessage[]>([
    {
      id: createId("assistant"),
      role: "assistant",
      kind: "text",
      text: "Describe your product.",
    },
  ]);
  const [idealCustomer, setIdealCustomer] = useState("");
  const [businessDescription, setBusinessDescription] = useState("");
  const [draftInput, setDraftInput] = useState("");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [pendingQuestion, setPendingQuestion] = useState<WorkflowQuestion | null>(
    null
  );
  const [answeredQuestions, setAnsweredQuestions] = useState<
    Array<{ questionId: string; prompt: string; answer: string }>
  >([]);
  const [leads, setLeads] = useState<RankedLead[]>([]);
  const [pipelineStatusMessage, setPipelineStatusMessage] = useState<string>("");
  const [sheetName] = useState("mapped_accounts");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  const sheetData = useMemo(() => leadsToSheetData(leads), [leads]);
  const gridHeaders = useMemo(() => {
    if (sheetData.headers.length > 0) {
      return sheetData.headers;
    }
    return Array.from({ length: EMPTY_COLUMN_COUNT }, (_, index) =>
      String.fromCharCode(65 + index)
    );
  }, [sheetData.headers]);

  const gridColumns = useMemo(() => {
    const rowNumberColumn = {
      key: "__rowNumber__",
      name: "",
      width: 44,
      frozen: true,
      resizable: false,
      sortable: false,
      renderCell: ({ row }: { row: Record<string, string | number> }) =>
        row.__rowNumber__,
      headerCellClass: "bg-[#f7fafc] text-[#a2afba]",
      cellClass: "bg-[#f8fbfd] text-[#a2afba]",
    };

    const dataColumns = gridHeaders.map((header, index) => ({
      key: `col-${index}`,
      name: header,
      width: 168,
      resizable: true,
      sortable: false,
      headerCellClass: "bg-[#f7fafc] text-[#566575]",
      cellClass: "bg-white text-[#43505f]",
    }));

    return [rowNumberColumn, ...dataColumns];
  }, [gridHeaders]);

  const gridRows = useMemo(() => {
    if (sheetData.rows.length > 0) {
      return sheetData.rows.map((row, rowIndex) => {
        const result: Record<string, string | number> = {
          id: rowIndex,
          __rowNumber__: rowIndex + 1,
        };
        gridHeaders.forEach((_, colIndex) => {
          result[`col-${colIndex}`] = row[colIndex] ?? "";
        });
        return result;
      });
    }

    return Array.from({ length: EMPTY_ROW_COUNT }, (_, rowIndex) => {
      const result: Record<string, string | number> = {
        id: rowIndex,
        __rowNumber__: rowIndex + 1,
      };
      gridHeaders.forEach((_, colIndex) => {
        result[`col-${colIndex}`] = "";
      });
      return result;
    });
  }, [gridHeaders, sheetData.rows]);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (container) {
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    }
  }, [messages, pendingQuestion, isSubmitting]);

  function appendAssistantText(text: string) {
    if (!text.trim()) {
      return;
    }
    setMessages((current) => [
      ...current,
      { id: createId("assistant"), role: "assistant", kind: "text", text },
    ]);
  }

  function appendUserText(text: string) {
    setMessages((current) => [
      ...current,
      { id: createId("user"), role: "user", kind: "text", text },
    ]);
  }

  function appendAssistantJson(title: string, value: unknown) {
    setMessages((current) => [
      ...current,
      {
        id: createId("assistant"),
        role: "assistant",
        kind: "json",
        title,
        value,
      },
    ]);
  }

  async function postJson(
    endpoint: string,
    payload: Record<string, unknown>,
    signal?: AbortSignal
  ) {
    const response = await fetch(`${BACKEND_BASE_URL}${endpoint}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(
        (data as { detail?: string; error?: string }).detail ||
          (data as { error?: string }).error ||
          "Backend request failed."
      );
    }
    return data as Record<string, unknown>;
  }

  async function runFindLeads(rawIcp: string) {
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const response = await fetch(`${BACKEND_BASE_URL}${FIND_LEADS_ENDPOINT}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        raw_icp: rawIcp,
        stream: true,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(
        (err as { detail?: string }).detail ?? "Failed to fetch leads."
      );
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("application/x-ndjson")) {
      return (await response.json()) as FindLeadsResponse;
    }

    if (!response.body) {
      throw new Error("Streaming response body was empty.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finalResult: FindLeadsResponse | null = null;
    let parseMetaSeen = false;

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
          continue;
        }

        let event: PipelineEvent;
        try {
          event = JSON.parse(trimmed) as PipelineEvent;
        } catch {
          continue;
        }

        if (event.type === "error") {
          throw new Error(event.message ?? "Lead pipeline failed.");
        }

        if (event.type === "status" && event.message) {
          setPipelineStatusMessage(event.message);
          appendAssistantText(event.message);
        }

        if (
          event.type === "status" &&
          event.step === "parse_icp" &&
          event.data &&
          typeof event.data === "object" &&
          !parseMetaSeen
        ) {
          parseMetaSeen = true;
          const payload = event.data as {
            structured_icp?: Record<string, unknown>;
            search_urls?: string[];
          };
          if (payload.structured_icp) {
            appendAssistantJson("Structured ICP", payload.structured_icp);
          }
          if (Array.isArray(payload.search_urls)) {
            appendAssistantJson("Search URLs", payload.search_urls);
          }
        }

        if (event.type === "result" && event.data && typeof event.data === "object") {
          finalResult = event.data as FindLeadsResponse;
        }
      }
    }

    if (!finalResult) {
      throw new Error("No final result event received from stream.");
    }
    return finalResult;
  }

  async function answerQuestion(optionId: string, value: string) {
    if (!pendingQuestion) {
      return;
    }

    const activeQuestion = pendingQuestion;
    setError(null);
    setIsSubmitting(true);
    setPendingQuestion(null);
    appendUserText(value);
    setAnsweredQuestions((current) => [
      ...current,
      {
        questionId: activeQuestion.id,
        prompt: activeQuestion.prompt,
        answer: value,
      },
    ]);

    try {
      const data = await postJson(QUALIFY_ANSWER_ENDPOINT, {
        session_id: sessionId,
        question_id: activeQuestion.id,
        selected_option_id: optionId,
        answer: value,
      });
      const normalized = normalizeWorkflowResponse(data);
      if (normalized.message) {
        appendAssistantText(normalized.message);
      }
      if (normalized.question) {
        setPendingQuestion(normalized.question);
      } else {
        await beginResearch(data);
      }
    } catch (submissionError) {
      setError(
        submissionError instanceof Error
          ? submissionError.message
          : "Failed to submit answer."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function beginResearch(qualificationPayload?: Record<string, unknown>) {
    setStage("researching");
    setLeads([]);
    setPipelineStatusMessage("Building your lead sheet");

    const payloadRawIcp =
      (qualificationPayload?.raw_icp as string | undefined) ??
      (qualificationPayload?.compiled_icp as string | undefined) ??
      (qualificationPayload?.final_icp as string | undefined);

    const rawIcp =
      payloadRawIcp && payloadRawIcp.trim().length > 0
        ? payloadRawIcp
        : composeRawIcp(idealCustomer, businessDescription, answeredQuestions);

    try {
      const result = await runFindLeads(rawIcp);
      setLeads(result.leads ?? []);
      appendAssistantText(
        `Lead sheet ready. Found ${(result.leads ?? []).length} ranked leads.`
      );
      setStage("results");
    } catch (submissionError) {
      if (
        submissionError instanceof Error &&
        submissionError.name === "AbortError"
      ) {
        appendAssistantText("Lead search cancelled.");
      } else {
        setError(
          submissionError instanceof Error
            ? submissionError.message
            : "Lead research failed."
        );
      }
      setStage("qualifying");
    } finally {
      abortControllerRef.current = null;
    }
  }

  function cancelInFlightRequest() {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  }

  function handleChatSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || !draftInput.trim()) {
      return;
    }
    const submitted = draftInput.trim();
    setDraftInput("");

    if (stage === "qualifying" && intakeStep === "ideal-customer" && !pendingQuestion) {
      setError(null);
      appendUserText(submitted);
      setIdealCustomer(submitted);
      setIntakeStep("done");
      void startQualificationFlowWithValues(submitted, businessDescription);
      return;
    }

    if (pendingQuestion) {
      if (pendingQuestion.allowCustomResponse) {
        void answerQuestion("custom", submitted);
        return;
      }
      setError("Choose one of the provided options to continue.");
      return;
    }
    if (stage === "qualifying") {
      setError("Waiting for the next backend question.");
      return;
    }
    appendUserText(submitted);
  }

  async function startQualificationFlowWithValues(
    ideal: string,
    business: string
  ) {
    setError(null);
    setIsSubmitting(true);
    setStage("qualifying");

    try {
      const data = await postJson(QUALIFY_START_ENDPOINT, {
        ideal_customer: ideal.trim(),
        business_description: business.trim(),
      });
      const normalized = normalizeWorkflowResponse(data);
      if (normalized.sessionId) {
        setSessionId(normalized.sessionId);
      }
      if (normalized.message) {
        appendAssistantText(normalized.message);
      }
      if (normalized.question) {
        setPendingQuestion(normalized.question);
      } else {
        await beginResearch(data);
      }
    } catch (submissionError) {
      setError(
        submissionError instanceof Error
          ? submissionError.message
          : "Failed to start qualification."
      );
      setStage("intake");
      setIntakeStep("ideal-customer");
    } finally {
      setIsSubmitting(false);
    }
  }

  function startProductIntake() {
    if (!draftInput.trim() || isSubmitting) {
      return;
    }

    const productAnswer = draftInput.trim();
    setDraftInput("");
    setError(null);
    setBusinessDescription(productAnswer);
    setStage("qualifying");
    setIntakeStep("ideal-customer");
    setMessages([
      {
        id: createId("assistant"),
        role: "assistant",
        kind: "text",
        text: "What does your product do?",
      },
      {
        id: createId("user"),
        role: "user",
        kind: "text",
        text: productAnswer,
      },
      {
        id: createId("assistant"),
        role: "assistant",
        kind: "text",
        text: "Who do you think your ideal customer is? (Don’t worry, this can be rough.)",
      },
    ]);
  }

  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const shouldShowSplitPanel = stage === "researching" || stage === "results";
  const showProductIntake = stage === "intake" && intakeStep === "product";

  if (showProductIntake) {
    return (
      <main className="flex h-dvh overflow-hidden bg-[#fcfeff] text-[#1b2430]">
        <FounderSidebar />
        <section className="flex h-full min-h-0 flex-1 overflow-hidden">
          <div className="relative flex h-full flex-1 items-center justify-center overflow-hidden px-8 py-10">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(52,178,168,0.08),transparent_54%)]" />
            <div className="absolute inset-x-[26%] top-[18%] h-[280px] bg-[rgba(52,178,168,0.05)] blur-3xl" />
            <div className="relative z-10 w-full max-w-[920px]">
              <div className="text-center">
                <div className="mb-5 inline-flex items-center gap-2 border border-[#d6e3e7] bg-white px-4 py-2 text-[12px] text-[#5e9892]">
                  <Sparkles className="size-3.5" />
                  Founder workspace
                </div>
                <h1 className="text-[42px] font-semibold tracking-[-0.06em] text-[#1b2430]">
                  What does your product do?
                </h1>
              </div>

              <div className="mx-auto mt-8 w-full max-w-[700px]">
                <FounderComposer
                  draftInput={draftInput}
                  isSubmitting={isSubmitting}
                  maxWidthClass="max-w-full"
                  minHeightClass="min-h-14"
                  onChange={setDraftInput}
                  onSubmit={(event) => {
                    event.preventDefault();
                    startProductIntake();
                  }}
                  placeholder="Describe your product, value proposition, and core use-case."
                />
              </div>

              {error ? (
                <div className="mx-auto mt-4 max-w-[700px] bg-[#fff2f1] px-4 py-3 text-[12px] text-[#912d2d]">
                  {error}
                </div>
              ) : null}
            </div>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="flex h-dvh overflow-hidden bg-[#fcfeff] text-[#1b2430]">
      <FounderSidebar />

      <section
        className={
          shouldShowSplitPanel
            ? "grid h-full min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(560px,54%)_minmax(0,46%)]"
            : "flex h-full min-h-0 flex-1 overflow-hidden"
        }
      >
        <FounderChatScreen
          centeredLayout={!shouldShowSplitPanel}
          composerMaxWidthClass={
            shouldShowSplitPanel ? "max-w-[460px]" : "max-w-[700px]"
          }
          draftInput={draftInput}
          error={error}
          isSubmitting={isSubmitting}
          messages={messages}
          messagesContainerRef={messagesContainerRef}
          onCancel={cancelInFlightRequest}
          onDraftChange={setDraftInput}
          onQuestionSelect={(optionId, value) => void answerQuestion(optionId, value)}
          onSubmit={handleChatSubmit}
          pendingQuestion={pendingQuestion}
          composerPlaceholder={
            stage === "intake"
              ? "Type your answer..."
              : pendingQuestion?.allowCustomResponse
                ? "Choose an option or type a custom answer..."
                : "Type here..."
          }
        />

        {shouldShowSplitPanel
          ? stage === "researching"
            ? (
              <FounderLoadingPreview statusMessage={pipelineStatusMessage} />
            )
            : (
              <FounderSpreadsheetPanel
                columnCount={gridHeaders.length}
                gridColumns={gridColumns}
                gridRows={gridRows}
                rowCount={sheetData.rows.length}
                sheetName={sheetName}
              />
            )
          : null}
      </section>
    </main>
  );
}
