"use client";

import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/client-api";
import {
  CAMERA_MOTION_PRESETS,
  LIGHTING_PRESETS,
  SHOT_PRESETS,
  STYLE_PRESETS
} from "@/lib/constants";
import { humanDuration, uid } from "@/lib/shared-utils";
import { Project, StoreData, VideoAsset } from "@/types/studio";
import "./studio-dashboard.css";

interface ApiKeyStatus {
  mode: "mock" | "live";
  hasKey: boolean;
  source: "session" | "environment" | "none";
  maskedKey: string | null;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function formatDateTime(input: string) {
  const date = new Date(input);
  return date.toLocaleString();
}

function buildProjectPatch(project: Project) {
  return {
    name: project.name,
    folder: project.folder,
    tags: project.tags,
    promptConfig: project.promptConfig,
    videoSettings: project.videoSettings,
    batchSettings: project.batchSettings,
    longVideo: project.longVideo,
    clientExport: project.clientExport,
    referenceImages: project.referenceImages,
    segments: project.segments,
    timeline: project.timeline
  };
}

function jobTone(status: string) {
  if (status === "completed") {
    return "tone-success";
  }

  if (status === "failed") {
    return "tone-danger";
  }

  if (status === "processing") {
    return "tone-info";
  }

  if (status === "canceled") {
    return "tone-neutral";
  }

  return "tone-warning";
}

export function StudioDashboard() {
  const [state, setState] = useState<StoreData | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [draft, setDraft] = useState<Project | null>(null);
  const [dirty, setDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);
  const [previewVideoId, setPreviewVideoId] = useState<string>("");
  const [newProject, setNewProject] = useState({
    name: "",
    folder: "/",
    tags: ""
  });
  const [referenceRole, setReferenceRole] = useState<"first_frame" | "style" | "character" | "environment">("first_frame");
  const [remixPrompt, setRemixPrompt] = useState("");
  const [remixChangeType, setRemixChangeType] = useState("color palette");
  const [scriptInput, setScriptInput] = useState("");
  const [storyboardScenes, setStoryboardScenes] = useState<Array<{ title: string; prompt: string; seconds: number }>>([]);
  const [costEstimate, setCostEstimate] = useState<{ perSecondUsd: number; estimatedTotalUsd: number } | null>(null);
  const [draggingClipId, setDraggingClipId] = useState<string>("");
  const [selectedLibraryItems, setSelectedLibraryItems] = useState<string[]>([]);
  const [pruneOptions, setPruneOptions] = useState({
    removeFromProvider: false,
    onlyUnused: true
  });
  const [optimizing, setOptimizing] = useState(false);
  const [activeView, setActiveView] = useState<"compose" | "queue" | "timeline" | "library" | "settings">("compose");
  const [queueFilter, setQueueFilter] = useState<"all" | "active" | "failed" | "completed">("all");
  const [libraryFilter, setLibraryFilter] = useState<"all" | "base" | "remix" | "stitched">("all");
  const [librarySearch, setLibrarySearch] = useState("");
  const [openSections, setOpenSections] = useState({
    project: true,
    prompt: true,
    video: true,
    references: false,
    remix: false,
    longVideo: false,
    storyboard: false,
    queueInsights: true,
    notifications: false
  });
  const [apiKeyStatus, setApiKeyStatus] = useState<ApiKeyStatus | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);
  const [savingApiKey, setSavingApiKey] = useState(false);

  const pollingRef = useRef<number | null>(null);
  const lastNotificationId = useRef<string>("");

  const fetchState = useCallback(async () => {
    const payload = await api.loadState();
    setState(payload);

    if (payload.projects.length === 0) {
      setSelectedProjectId("");
      return;
    }

    const hasSelected = payload.projects.some(
      (project) => project.id === selectedProjectId
    );

    if (!hasSelected) {
      setSelectedProjectId(payload.projects[0].id);
    }
  }, [selectedProjectId]);

  const loadApiKeyStatus = useCallback(async () => {
    try {
      const status = await api.getApiKeyStatus();
      setApiKeyStatus(status);
      if (status.mode === "live" && !status.hasKey) {
        setShowApiKeyModal(true);
      }
    } catch {
      setApiKeyStatus({
        mode: "live",
        hasKey: false,
        source: "none",
        maskedKey: null
      });
    }
  }, []);

  useEffect(() => {
    void fetchState();
    void loadApiKeyStatus();

    pollingRef.current = window.setInterval(() => {
      void fetchState();
    }, 3000);

    return () => {
      if (pollingRef.current) {
        window.clearInterval(pollingRef.current);
      }
    };
  }, [fetchState, loadApiKeyStatus]);

  const selectedProject = useMemo(
    () => state?.projects.find((project) => project.id === selectedProjectId),
    [state, selectedProjectId]
  );

  const projectJobs = useMemo(
    () =>
      (state?.jobs ?? [])
        .filter((job) => job.projectId === selectedProjectId)
        .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)),
    [state?.jobs, selectedProjectId]
  );

  const projectVideos = useMemo(
    () =>
      (state?.videos ?? [])
        .filter((video) => video.projectId === selectedProjectId)
        .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)),
    [state?.videos, selectedProjectId]
  );

  const previewVideo = useMemo(
    () => projectVideos.find((video) => video.id === previewVideoId) ?? projectVideos[0],
    [projectVideos, previewVideoId]
  );

  useEffect(() => {
    if (selectedProject && !dirty) {
      setDraft(deepClone(selectedProject));
    }
  }, [dirty, selectedProject]);

  useEffect(() => {
    const latest = state?.notifications[0];
    const soundEnabled = state?.settings.notifications.soundAlert;

    if (!latest || !soundEnabled || latest.id === lastNotificationId.current) {
      return;
    }

    lastNotificationId.current = latest.id;

    try {
      const ctx = new AudioContext();
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      oscillator.type = "triangle";
      oscillator.frequency.setValueAtTime(latest.level === "error" ? 200 : 520, ctx.currentTime);
      gainNode.gain.setValueAtTime(0.08, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.24);
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.24);
    } catch {
      // sound is optional
    }
  }, [state?.notifications, state?.settings.notifications.soundAlert]);

  useEffect(() => {
    if (!dirty || !draft) {
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        setIsSaving(true);
        await api.updateProject(draft.id, buildProjectPatch(draft));
        setDirty(false);
      } catch (error) {
        const text = error instanceof Error ? error.message : "Failed to auto-save";
        setMessage({ type: "error", text });
      } finally {
        setIsSaving(false);
      }
    }, 800);

    return () => {
      window.clearTimeout(timer);
    };
  }, [draft, dirty]);

  const setDraftMutator = useCallback((mutator: (input: Project) => void) => {
    setDraft((previous) => {
      if (!previous) {
        return previous;
      }

      const next = deepClone(previous);
      mutator(next);
      setDirty(true);
      return next;
    });
  }, []);

  const persistNow = useCallback(async () => {
    if (!draft) {
      return;
    }

    setIsSaving(true);
    await api.updateProject(draft.id, buildProjectPatch(draft));
    setDirty(false);
    setIsSaving(false);
  }, [draft]);

  async function reload() {
    await fetchState();
  }

  function canRunProviderActions() {
    if (!apiKeyStatus) {
      return false;
    }

    if (apiKeyStatus.mode === "mock") {
      return true;
    }

    return apiKeyStatus.hasKey;
  }

  function ensureProviderReady() {
    if (canRunProviderActions()) {
      return true;
    }

    setShowApiKeyModal(true);
    setMessage({
      type: "error",
      text: "Add your OpenAI API key to start rendering."
    });
    return false;
  }

  async function withAction(action: () => Promise<void>, successText: string) {
    try {
      await action();
      setMessage({ type: "success", text: successText });
      await reload();
    } catch (error) {
      const text = error instanceof Error ? error.message : "Action failed";
      setMessage({ type: "error", text });
    }
  }

  async function createProject() {
    if (!newProject.name.trim()) {
      setMessage({ type: "error", text: "Project name is required" });
      return;
    }

    await withAction(async () => {
      const response = await api.createProject(newProject);
      setSelectedProjectId(response.project.id);
      setNewProject({ name: "", folder: "/", tags: "" });
    }, "Project created");
  }

  async function generateBatch() {
    if (!draft) {
      return;
    }
    if (!ensureProviderReady()) {
      return;
    }

    await withAction(async () => {
      await persistNow();
      await api.enqueueBatch(draft.id, draft.batchSettings.variants);
    }, `${draft.batchSettings.variants} render job(s) queued`);
  }

  async function generateSingle() {
    if (!draft) {
      return;
    }
    if (!ensureProviderReady()) {
      return;
    }

    await withAction(async () => {
      await persistNow();
      await api.enqueueGenerate(draft.id);
    }, "Single render queued");
  }

  async function generateLongVideo() {
    if (!draft) {
      return;
    }
    if (!ensureProviderReady()) {
      return;
    }

    await withAction(async () => {
      await persistNow();
      await api.enqueueLongVideo(draft.id);
    }, "One-click long video pipeline queued");
  }

  async function stitchTimeline() {
    if (!draft) {
      return;
    }

    await withAction(async () => {
      await persistNow();
      await api.enqueueStitch(draft.id);
    }, "Timeline stitch queued");
  }

  async function optimizePrompt() {
    if (!draft?.promptConfig.mainPrompt.trim()) {
      setMessage({ type: "error", text: "Enter a prompt first" });
      return;
    }

    setOptimizing(true);
    await withAction(async () => {
      const response = await api.optimizePrompt(draft.promptConfig.mainPrompt);
      setDraftMutator((target) => {
        target.promptConfig.mainPrompt = response.optimizedPrompt;
      });
      setMessage({
        type: response.validation.valid ? "success" : "error",
        text: response.validation.reason
      });
    }, "Prompt optimized");
    setOptimizing(false);
  }

  async function uploadReference(event: ChangeEvent<HTMLInputElement>) {
    if (!draft) {
      return;
    }

    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    await withAction(async () => {
      await api.uploadReference(draft.id, referenceRole, file);
    }, "Reference image uploaded");

    event.target.value = "";
  }

  async function createVersionSnapshot() {
    if (!draft) {
      return;
    }

    await withAction(async () => {
      await api.snapshotProject(draft.id, `Snapshot ${new Date().toLocaleTimeString()}`);
    }, "Version snapshot created");
  }

  async function restoreVersion(versionId: string) {
    if (!draft) {
      return;
    }

    await withAction(async () => {
      await api.restoreProjectVersion(draft.id, versionId);
      setDirty(false);
    }, "Version restored");
  }

  async function cancelJob(jobId: string) {
    await withAction(async () => {
      await api.cancelJob(jobId);
    }, "Job canceled");
  }

  async function retryJob(jobId: string, jobType?: string) {
    if (jobType !== "stitch" && !ensureProviderReady()) {
      return;
    }
    await withAction(async () => {
      await api.retryJob(jobId);
    }, "Retry queued");
  }

  async function startRemix(video: VideoAsset) {
    if (!draft || !remixPrompt.trim()) {
      setMessage({ type: "error", text: "Select a video and write a remix prompt" });
      return;
    }
    if (!ensureProviderReady()) {
      return;
    }

    await withAction(async () => {
      await api.remixVideo(video.id, {
        projectId: draft.id,
        prompt: remixPrompt,
        changeType: remixChangeType
      });
      setRemixPrompt("");
    }, "Remix job queued");
  }

  async function runStoryboard() {
    if (!scriptInput.trim()) {
      setMessage({ type: "error", text: "Paste a script first" });
      return;
    }

    try {
      const response = await api.storyboard(scriptInput, draft?.longVideo.chunkSeconds ?? 8);
      setStoryboardScenes(response.scenes);
      setMessage({ type: "success", text: `Generated ${response.scenes.length} storyboard scene(s)` });
    } catch (error) {
      const text = error instanceof Error ? error.message : "Storyboard generation failed";
      setMessage({ type: "error", text });
    }
  }

  async function runScriptPipeline() {
    if (!draft || !scriptInput.trim()) {
      setMessage({ type: "error", text: "Need a project and script" });
      return;
    }

    await withAction(async () => {
      await api.scriptPipeline(draft.id, scriptInput, draft.longVideo.chunkSeconds);
      setDirty(false);
    }, "Script converted into progressive segments");
  }

  async function estimateRenderCost() {
    if (!draft) {
      return;
    }

    try {
      const response = await api.estimateCost(
        draft.videoSettings.model,
        draft.videoSettings.seconds,
        draft.batchSettings.variants
      );
      setCostEstimate(response.estimate);
    } catch (error) {
      const text = error instanceof Error ? error.message : "Cost estimate failed";
      setMessage({ type: "error", text });
    }
  }

  async function archiveSelected() {
    if (selectedLibraryItems.length === 0) {
      setMessage({ type: "error", text: "Select videos in library first" });
      return;
    }

    await withAction(async () => {
      await api.archiveVideos(selectedLibraryItems);
      setSelectedLibraryItems([]);
    }, "Selected videos archived locally");
  }

  async function pruneStorage() {
    if (pruneOptions.removeFromProvider && !ensureProviderReady()) {
      return;
    }

    await withAction(async () => {
      await api.pruneStorage(pruneOptions);
      setSelectedLibraryItems([]);
    }, "Storage pruning complete");
  }

  async function saveApiKey() {
    if (!apiKeyInput.trim()) {
      setMessage({ type: "error", text: "Enter a valid API key." });
      return;
    }

    try {
      setSavingApiKey(true);
      const status = await api.setApiKey(apiKeyInput.trim());
      setApiKeyStatus(status);
      setApiKeyInput("");
      setShowApiKeyModal(false);
      setMessage({ type: "success", text: "API key connected." });
    } catch (error) {
      const text = error instanceof Error ? error.message : "Unable to save API key";
      setMessage({ type: "error", text });
    } finally {
      setSavingApiKey(false);
    }
  }

  async function clearApiKey() {
    try {
      setSavingApiKey(true);
      const status = await api.clearApiKey();
      setApiKeyStatus(status);
      if (status.mode === "live" && !status.hasKey) {
        setShowApiKeyModal(true);
      }
      setMessage({ type: "info", text: "Session API key removed." });
    } catch (error) {
      const text = error instanceof Error ? error.message : "Unable to remove API key";
      setMessage({ type: "error", text });
    } finally {
      setSavingApiKey(false);
    }
  }

  async function saveSettings() {
    if (!state) {
      return;
    }

    await withAction(async () => {
      await api.updateSettings(state.settings);
    }, "Global settings saved");
  }

  function addCurrentPromptToFavorites() {
    if (!draft?.promptConfig.mainPrompt.trim()) {
      return;
    }

    setDraftMutator((target) => {
      const prompt = target.promptConfig.mainPrompt.trim();
      if (!target.promptConfig.favoritePromptIds.includes(prompt)) {
        target.promptConfig.favoritePromptIds.unshift(prompt);
      }
    });
  }

  function applyTemplate(templateText: string) {
    setDraftMutator((target) => {
      target.promptConfig.mainPrompt = templateText;
    });
  }

  function setPresetField(field: "stylePreset" | "shotType" | "cameraMotion" | "lighting", value: string) {
    setDraftMutator((target) => {
      target.promptConfig[field] = value;
    });
  }

  function autoSegmentCurrentDraft() {
    if (!draft) {
      return;
    }

    const segmentCount = Math.max(1, Math.ceil(draft.longVideo.targetTotalSeconds / draft.longVideo.chunkSeconds));

    setDraftMutator((target) => {
      target.segments = Array.from({ length: segmentCount }, (_, index) => ({
        id: uid("seg"),
        projectId: target.id,
        orderIndex: index,
        promptOverride:
          target.longVideo.promptMode === "progressive"
            ? target.longVideo.progressivePrompts[index] ?? ""
            : "",
        status: "queued",
        startOffsetSeconds: index * target.longVideo.chunkSeconds,
        endOffsetSeconds: Math.min(
          target.longVideo.targetTotalSeconds,
          (index + 1) * target.longVideo.chunkSeconds
        ),
        name: `Segment ${index + 1}`
      }));

      target.timeline = target.segments.map((segment) => ({
        id: uid("clip"),
        projectId: target.id,
        segmentId: segment.id,
        orderIndex: segment.orderIndex,
        videoId: segment.videoId,
        label: segment.name,
        trimStart: 0,
        trimEnd: 0
      }));
    });
  }

  function reorderTimeline(dragId: string, targetId: string) {
    setDraftMutator((target) => {
      const timeline = target.timeline.slice().sort((a, b) => a.orderIndex - b.orderIndex);
      const from = timeline.findIndex((clip) => clip.id === dragId);
      const to = timeline.findIndex((clip) => clip.id === targetId);

      if (from < 0 || to < 0 || from === to) {
        return;
      }

      const [moved] = timeline.splice(from, 1);
      timeline.splice(to, 0, moved);

      timeline.forEach((clip, index) => {
        clip.orderIndex = index;
        const segment = target.segments.find((entry) => entry.id === clip.segmentId);
        if (segment) {
          segment.orderIndex = index;
        }
      });

      target.timeline = timeline;
      target.segments = target.segments.slice().sort((a, b) => a.orderIndex - b.orderIndex);
    });
  }

  function addVideoToTimeline(videoId: string) {
    if (!draft) {
      return;
    }

    const video = projectVideos.find((entry) => entry.id === videoId);
    if (!video) {
      return;
    }

    setDraftMutator((target) => {
      const order = target.timeline.length;
      const segmentId = uid("seg");

      target.segments.push({
        id: segmentId,
        projectId: target.id,
        orderIndex: order,
        promptOverride: video.prompt,
        status: "completed",
        startOffsetSeconds: order * target.longVideo.chunkSeconds,
        endOffsetSeconds: (order + 1) * target.longVideo.chunkSeconds,
        name: `Clip ${order + 1}`,
        videoId
      });

      target.timeline.push({
        id: uid("clip"),
        projectId: target.id,
        segmentId,
        orderIndex: order,
        videoId,
        label: `Clip ${order + 1}`,
        trimStart: 0,
        trimEnd: 0
      });
    });

    setMessage({ type: "success", text: "Video added to timeline" });
  }

  function removeTimelineClip(clipId: string) {
    setDraftMutator((target) => {
      const clip = target.timeline.find((entry) => entry.id === clipId);
      if (!clip) {
        return;
      }

      target.timeline = target.timeline.filter((entry) => entry.id !== clipId);
      target.segments = target.segments.filter((segment) => segment.id !== clip.segmentId);
      target.timeline
        .sort((a, b) => a.orderIndex - b.orderIndex)
        .forEach((entry, index) => {
          entry.orderIndex = index;
        });
      target.segments
        .sort((a, b) => a.orderIndex - b.orderIndex)
        .forEach((entry, index) => {
          entry.orderIndex = index;
        });
    });
  }

  async function persistTimelineNow() {
    if (!draft) {
      return;
    }

    await withAction(async () => {
      await api.saveTimeline(draft.id, draft.segments, draft.timeline);
      setDirty(false);
    }, "Timeline saved");
  }

  async function deleteVideo(video: VideoAsset) {
    const confirmed = window.confirm(`Delete video ${video.id}?`);
    if (!confirmed) {
      return;
    }

    await withAction(async () => {
      await api.deleteVideo(video.id, false);
      setSelectedLibraryItems((previous) => previous.filter((id) => id !== video.id));
    }, "Video deleted");
  }

  function activeProgressStats() {
    const queue = projectJobs;
    const active = queue.filter((job) => job.status === "processing").length;
    const queued = queue.filter((job) => job.status === "queued").length;
    const completed = queue.filter((job) => job.status === "completed").length;

    return {
      active,
      queued,
      completed
    };
  }

  function toggleSection(section: keyof typeof openSections) {
    setOpenSections((previous) => ({
      ...previous,
      [section]: !previous[section]
    }));
  }

  const remixSource = previewVideo;
  const remixChildren = projectVideos.filter(
    (video) => video.parentVideoId === (remixSource?.openaiVideoId ?? remixSource?.id)
  );

  const progressStats = activeProgressStats();

  const queueItems = useMemo(() => {
    if (queueFilter === "active") {
      return projectJobs.filter((job) => job.status === "queued" || job.status === "processing");
    }

    if (queueFilter === "failed") {
      return projectJobs.filter((job) => job.status === "failed" || job.status === "canceled");
    }

    if (queueFilter === "completed") {
      return projectJobs.filter((job) => job.status === "completed");
    }

    return projectJobs;
  }, [projectJobs, queueFilter]);

  const libraryItems = useMemo(() => {
    const search = librarySearch.trim().toLowerCase();

    return projectVideos.filter((video) => {
      if (libraryFilter === "stitched" && !video.tags.includes("stitched")) {
        return false;
      }

      if (libraryFilter === "remix" && !video.parentVideoId) {
        return false;
      }

      if (libraryFilter === "base" && video.parentVideoId) {
        return false;
      }

      if (!search) {
        return true;
      }

      return (
        video.id.toLowerCase().includes(search) ||
        video.prompt.toLowerCase().includes(search) ||
        video.model.toLowerCase().includes(search)
      );
    });
  }, [libraryFilter, librarySearch, projectVideos]);

  const archivedProjects = state?.projects.filter((project) => project.archived) ?? [];

  if (!state || !draft) {
    return (
      <main className="studio-modern loading-shell">
        <div className="loader-card">Booting Sora Studio workspace...</div>
      </main>
    );
  }

  return (
    <main className="studio-modern">
      <header className="workspace-hero">
        <div className="hero-title">
          <h1>Sora Studio</h1>
          <p>Organized production workspace with contextual controls, clean flows, and focused editing views.</p>
        </div>

        <div className="hero-controls">
          <div className="hero-select-row">
            <select
              value={selectedProjectId}
              onChange={(event) => {
                setSelectedProjectId(event.target.value);
                setDirty(false);
              }}
            >
              {state.projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
            <button className="btn accent" onClick={() => void generateSingle()} disabled={!canRunProviderActions()}>
              Generate
            </button>
            <button className="btn accent" onClick={() => void generateBatch()} disabled={!canRunProviderActions()}>
              Batch
            </button>
            <button
              className="btn"
              onClick={() => {
                setDraftMutator((target) => {
                  target.longVideo.targetTotalSeconds = 60;
                });
                void generateLongVideo();
              }}
              disabled={!canRunProviderActions()}
            >
              One-click 60s
            </button>
          </div>

          <div className="hero-status-row">
            <span className={`status-pill ${dirty ? "warn" : "ok"}`}>{dirty ? "Unsaved draft" : "Synced"}</span>
            <span className="status-pill info">{isSaving ? "Auto-saving..." : `Autosaved ${formatDateTime(draft.autosavedAt)}`}</span>
            {apiKeyStatus ? (
              <span className={`status-pill ${canRunProviderActions() ? "ok" : "warn"}`}>
                {apiKeyStatus.mode === "mock"
                  ? "Mock mode"
                  : apiKeyStatus.hasKey
                    ? `API ready (${apiKeyStatus.maskedKey ?? "connected"})`
                    : "API key required"}
              </span>
            ) : (
              <span className="status-pill warn">Checking API key...</span>
            )}
            <button className="btn" onClick={() => void persistNow()}>
              Save now
            </button>
            <button className="btn" onClick={() => setShowApiKeyModal(true)}>
              {apiKeyStatus?.hasKey ? "Update API key" : "Connect API key"}
            </button>
            {apiKeyStatus?.source === "session" && (
              <button className="btn danger" onClick={() => void clearApiKey()} disabled={savingApiKey}>
                Remove key
              </button>
            )}
          </div>
        </div>
      </header>

      <section className="workspace-layout">
        <aside className="workspace-nav">
          <p className="workflow-label">Workflow</p>
          <button className={`nav-tab ${activeView === "compose" ? "active" : ""}`} onClick={() => setActiveView("compose")}>
            1. Prompt + Setup
          </button>
          <button className={`nav-tab ${activeView === "queue" ? "active" : ""}`} onClick={() => setActiveView("queue")}>
            2. Queue Details
          </button>
          <button className={`nav-tab ${activeView === "timeline" ? "active" : ""}`} onClick={() => setActiveView("timeline")}>
            3. Timeline
          </button>
          <button className={`nav-tab ${activeView === "library" ? "active" : ""}`} onClick={() => setActiveView("library")}>
            4. Library
          </button>
          <button className={`nav-tab ${activeView === "settings" ? "active" : ""}`} onClick={() => setActiveView("settings")}>
            5. Settings
          </button>
          <p className="subtle-text">Queue and notifications stay visible on the right while you work.</p>
        </aside>

        <section className="workspace-body">
          {activeView === "compose" && (
            <div className="compose-layout">
              <div className="compose-column">
                <section className="panel-card">
                  <div className="panel-head">
                    <h2>Project Studio</h2>
                    <button className="btn tiny" onClick={() => toggleSection("project")}>
                      {openSections.project ? "Hide" : "Show"}
                    </button>
                  </div>
                  {openSections.project && (
                    <div className="panel-body">
                      <div className="project-create-inline">
                        <label>
                          New project name
                          <input
                            value={newProject.name}
                            onChange={(event) => setNewProject((current) => ({ ...current, name: event.target.value }))}
                            placeholder="Nike Summer Ad"
                          />
                        </label>
                        <label>
                          Folder / campaign
                          <input
                            value={newProject.folder}
                            onChange={(event) => setNewProject((current) => ({ ...current, folder: event.target.value }))}
                            placeholder="/client/nike/summer-2026"
                          />
                        </label>
                        <label className="span-2">
                          Tags
                          <input
                            value={newProject.tags}
                            onChange={(event) => setNewProject((current) => ({ ...current, tags: event.target.value }))}
                            placeholder="client:nike,campaign:summer,ugc"
                          />
                        </label>
                        <button className="btn accent" onClick={() => void createProject()}>
                          Create project
                        </button>
                      </div>

                      <div className="form-grid two">
                        <label>
                          Name
                          <input
                            value={draft.name}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.name = event.target.value;
                              })
                            }
                          />
                        </label>
                        <label>
                          Folder
                          <input
                            value={draft.folder}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.folder = event.target.value;
                              })
                            }
                          />
                        </label>
                        <label className="span-2">
                          Tags
                          <input
                            value={draft.tags.join(",")}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.tags = event.target.value
                                  .split(",")
                                  .map((entry) => entry.trim())
                                  .filter(Boolean);
                              })
                            }
                          />
                        </label>
                      </div>

                      <div className="row wrap">
                        <button
                          className="btn"
                          onClick={() =>
                            void withAction(async () => {
                              await api.duplicateProject(draft.id);
                            }, "Project duplicated")
                          }
                        >
                          Duplicate
                        </button>
                        <button
                          className="btn"
                          onClick={() =>
                            void withAction(
                              async () => {
                                await api.archiveProject(draft.id, !draft.archived);
                              },
                              draft.archived ? "Project unarchived" : "Project archived"
                            )
                          }
                        >
                          {draft.archived ? "Unarchive" : "Archive"}
                        </button>
                        <button
                          className="btn danger"
                          onClick={() =>
                            void withAction(
                              async () => {
                                if (state.projects.length <= 1) {
                                  setMessage({
                                    type: "error",
                                    text: "At least one project must remain. Create another project first."
                                  });
                                  return;
                                }

                                const confirmed = window.confirm(`Delete project ${draft.name}?`);
                                if (!confirmed) {
                                  return;
                                }

                                await api.deleteProject(draft.id);
                                setSelectedProjectId(state.projects.find((entry) => entry.id !== draft.id)?.id ?? "");
                                setDirty(false);
                              },
                              "Project deleted"
                            )
                          }
                        >
                          Delete
                        </button>
                      </div>
                      <p className="subtle-text">Archived projects: {archivedProjects.length}</p>
                    </div>
                  )}
                </section>

                <section className="panel-card">
                  <div className="panel-head">
                    <h2>Prompt Lab</h2>
                    <button className="btn tiny" onClick={() => toggleSection("prompt")}>
                      {openSections.prompt ? "Hide" : "Show"}
                    </button>
                  </div>
                  {openSections.prompt && (
                    <div className="panel-body">
                      <label>
                        Main prompt
                        <textarea
                          value={draft.promptConfig.mainPrompt}
                          onChange={(event) =>
                            setDraftMutator((target) => {
                              target.promptConfig.mainPrompt = event.target.value;
                            })
                          }
                        />
                      </label>
                      <label>
                        Negative prompt
                        <textarea
                          value={draft.promptConfig.negativePrompt}
                          onChange={(event) =>
                            setDraftMutator((target) => {
                              target.promptConfig.negativePrompt = event.target.value;
                            })
                          }
                        />
                      </label>

                      <div className="form-grid two">
                        <label>
                          Style
                          <select value={draft.promptConfig.stylePreset} onChange={(event) => setPresetField("stylePreset", event.target.value)}>
                            {STYLE_PRESETS.map((preset) => (
                              <option key={preset} value={preset}>
                                {preset}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Shot
                          <select value={draft.promptConfig.shotType} onChange={(event) => setPresetField("shotType", event.target.value)}>
                            {SHOT_PRESETS.map((preset) => (
                              <option key={preset} value={preset}>
                                {preset}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Camera
                          <select value={draft.promptConfig.cameraMotion} onChange={(event) => setPresetField("cameraMotion", event.target.value)}>
                            {CAMERA_MOTION_PRESETS.map((preset) => (
                              <option key={preset} value={preset}>
                                {preset}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Lighting
                          <select value={draft.promptConfig.lighting} onChange={(event) => setPresetField("lighting", event.target.value)}>
                            {LIGHTING_PRESETS.map((preset) => (
                              <option key={preset} value={preset}>
                                {preset}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div className="row wrap">
                        <button className="btn" onClick={() => void optimizePrompt()} disabled={optimizing}>
                          {optimizing ? "Optimizing..." : "Optimize prompt"}
                        </button>
                        <button className="btn" onClick={addCurrentPromptToFavorites}>
                          Save favorite
                        </button>
                      </div>

                      <div className="disclosure-group">
                        <details>
                          <summary>Templates</summary>
                          <div className="template-list">
                            {state.templates.map((template) => (
                              <button key={template.id} className="template-item" onClick={() => applyTemplate(template.body)}>
                                <span>{template.name}</span>
                                <small>{template.category}</small>
                              </button>
                            ))}
                          </div>
                        </details>

                        <details>
                          <summary>History</summary>
                          <div className="history-list">
                            {draft.promptConfig.promptHistory.slice(0, 8).map((item) => (
                              <button
                                className="ghost-link"
                                key={item}
                                onClick={() =>
                                  setDraftMutator((target) => {
                                    target.promptConfig.mainPrompt = item;
                                  })
                                }
                              >
                                {item.slice(0, 110)}
                              </button>
                            ))}
                          </div>
                        </details>

                        <details>
                          <summary>Favorites</summary>
                          <div className="history-list">
                            {draft.promptConfig.favoritePromptIds.map((item) => (
                              <button
                                className="ghost-link"
                                key={item}
                                onClick={() =>
                                  setDraftMutator((target) => {
                                    target.promptConfig.mainPrompt = item;
                                  })
                                }
                              >
                                {item.slice(0, 110)}
                              </button>
                            ))}
                          </div>
                        </details>
                      </div>
                    </div>
                  )}
                </section>

                <section className="panel-card">
                  <div className="panel-head">
                    <h2>Render Setup</h2>
                    <button className="btn tiny" onClick={() => toggleSection("video")}>
                      {openSections.video ? "Hide" : "Show"}
                    </button>
                  </div>
                  {openSections.video && (
                    <div className="panel-body">
                      <div className="form-grid two">
                        <label>
                          Model
                          <select
                            value={draft.videoSettings.model}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.videoSettings.model = event.target.value as "sora-2" | "sora-2-pro";
                              })
                            }
                          >
                            <option value="sora-2">sora-2</option>
                            <option value="sora-2-pro">sora-2-pro</option>
                          </select>
                        </label>
                        <label>
                          Duration (sec)
                          <input
                            type="number"
                            min={4}
                            max={60}
                            value={draft.videoSettings.seconds}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.videoSettings.seconds = Number(event.target.value);
                              })
                            }
                          />
                        </label>
                        <label>
                          Resolution
                          <select
                            value={draft.videoSettings.sizePreset}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.videoSettings.sizePreset = event.target.value as "720p" | "1080p";
                                if (target.videoSettings.sizePreset === "720p") {
                                  target.videoSettings.width = target.videoSettings.aspectRatio === "16:9" ? 1280 : 720;
                                  target.videoSettings.height = target.videoSettings.aspectRatio === "9:16" ? 1280 : 720;
                                } else {
                                  target.videoSettings.width = target.videoSettings.aspectRatio === "16:9" ? 1920 : 1080;
                                  target.videoSettings.height = target.videoSettings.aspectRatio === "9:16" ? 1920 : 1080;
                                }
                              })
                            }
                          >
                            <option value="720p">720p</option>
                            <option value="1080p">1080p</option>
                          </select>
                        </label>
                        <label>
                          Aspect
                          <select
                            value={draft.videoSettings.aspectRatio}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.videoSettings.aspectRatio = event.target.value as "16:9" | "9:16" | "1:1" | "custom";
                              })
                            }
                          >
                            <option value="16:9">16:9</option>
                            <option value="9:16">9:16</option>
                            <option value="1:1">1:1</option>
                            <option value="custom">Custom</option>
                          </select>
                        </label>
                        {draft.videoSettings.aspectRatio === "custom" && (
                          <>
                            <label>
                              Aspect W
                              <input
                                type="number"
                                min={1}
                                value={draft.videoSettings.customAspectW}
                                onChange={(event) =>
                                  setDraftMutator((target) => {
                                    target.videoSettings.customAspectW = Number(event.target.value);
                                  })
                                }
                              />
                            </label>
                            <label>
                              Aspect H
                              <input
                                type="number"
                                min={1}
                                value={draft.videoSettings.customAspectH}
                                onChange={(event) =>
                                  setDraftMutator((target) => {
                                    target.videoSettings.customAspectH = Number(event.target.value);
                                  })
                                }
                              />
                            </label>
                          </>
                        )}
                        <label>
                          FPS
                          <input
                            type="number"
                            min={12}
                            max={60}
                            value={draft.videoSettings.fps}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.videoSettings.fps = Number(event.target.value);
                              })
                            }
                          />
                        </label>
                      </div>

                      <p className="subtle-text">
                        Output frame: {draft.videoSettings.width}x{draft.videoSettings.height}
                      </p>

                      <div className="form-grid two">
                        <label>
                          Variants
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={draft.batchSettings.variants}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.batchSettings.variants = Number(event.target.value);
                              })
                            }
                          />
                        </label>
                        <label>
                          Seed
                          <input
                            type="number"
                            value={draft.batchSettings.seed}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.batchSettings.seed = Number(event.target.value);
                              })
                            }
                          />
                        </label>
                        <label className="toggle-row">
                          <input
                            type="checkbox"
                            checked={draft.batchSettings.randomSeed}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.batchSettings.randomSeed = event.target.checked;
                              })
                            }
                          />
                          Random seed
                        </label>
                        <label className="toggle-row">
                          <input
                            type="checkbox"
                            checked={draft.batchSettings.lockedSeed}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.batchSettings.lockedSeed = event.target.checked;
                              })
                            }
                          />
                          Lock seed
                        </label>
                      </div>
                      <div className="row wrap">
                        <button className="btn" onClick={() => void estimateRenderCost()}>
                          Estimate cost
                        </button>
                        {costEstimate && (
                          <span className="status-pill info">
                            ${costEstimate.estimatedTotalUsd.toFixed(2)} (${costEstimate.perSecondUsd.toFixed(2)}/sec)
                          </span>
                        )}
                      </div>

                      <div className="quick-generate-card">
                        <div>
                          <strong>Generate from these settings</strong>
                          <p className="subtle-text">
                            Main render actions live here so you can run immediately after editing prompt and output settings.
                          </p>
                        </div>
                        <div className="row wrap">
                          <button className="btn accent" onClick={() => void generateSingle()} disabled={!canRunProviderActions()}>
                            Generate now
                          </button>
                          <button className="btn accent" onClick={() => void generateBatch()} disabled={!canRunProviderActions()}>
                            Batch ({draft.batchSettings.variants})
                          </button>
                          <button className="btn" onClick={() => void generateLongVideo()} disabled={!canRunProviderActions()}>
                            Generate {draft.longVideo.targetTotalSeconds}s
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </section>

                <section className="panel-card">
                  <div className="panel-head">
                    <h2>Reference Images</h2>
                    <button className="btn tiny" onClick={() => toggleSection("references")}>
                      {openSections.references ? "Hide" : "Show"}
                    </button>
                  </div>
                  {openSections.references && (
                    <div className="panel-body">
                      <div className="form-grid two">
                        <label>
                          Reference role
                          <select value={referenceRole} onChange={(event) => setReferenceRole(event.target.value as typeof referenceRole)}>
                            <option value="first_frame">Use as first frame</option>
                            <option value="style">Style reference</option>
                            <option value="character">Character reference</option>
                            <option value="environment">Environment reference</option>
                          </select>
                        </label>
                        <label>
                          Upload image
                          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadReference} />
                        </label>
                      </div>
                      <div className="reference-grid">
                        {draft.referenceImages.map((reference) => (
                          <article key={reference.id} className="reference-card">
                            <img src={reference.url} alt={reference.filename} />
                            <small>
                              {reference.role} · {reference.width}x{reference.height}
                            </small>
                          </article>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                <section className="panel-card">
                  <div className="panel-head">
                    <h2>Remix Studio</h2>
                    <button className="btn tiny" onClick={() => toggleSection("remix")}>
                      {openSections.remix ? "Hide" : "Show"}
                    </button>
                  </div>
                  {openSections.remix && (
                    <div className="panel-body">
                      <div className="form-grid two">
                        <label>
                          Source
                          <select value={previewVideo?.id ?? ""} onChange={(event) => setPreviewVideoId(event.target.value)}>
                            {projectVideos.map((video) => (
                              <option key={video.id} value={video.id}>
                                {video.id.slice(-8)} · {video.model}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Change focus
                          <select value={remixChangeType} onChange={(event) => setRemixChangeType(event.target.value)}>
                            <option>color palette</option>
                            <option>lighting</option>
                            <option>object</option>
                            <option>environment</option>
                            <option>mood</option>
                          </select>
                        </label>
                      </div>
                      <label>
                        Edit prompt
                        <textarea value={remixPrompt} onChange={(event) => setRemixPrompt(event.target.value)} />
                      </label>
                      <button className="btn accent" onClick={() => remixSource && void startRemix(remixSource)} disabled={!canRunProviderActions()}>
                        Start remix
                      </button>
                    </div>
                  )}
                </section>

                <section className="panel-card">
                  <div className="panel-head">
                    <h2>Long Video Builder</h2>
                    <button className="btn tiny" onClick={() => toggleSection("longVideo")}>
                      {openSections.longVideo ? "Hide" : "Show"}
                    </button>
                  </div>
                  {openSections.longVideo && (
                    <div className="panel-body">
                      <div className="form-grid two">
                        <label>
                          Target length (s)
                          <input
                            type="number"
                            min={12}
                            max={600}
                            value={draft.longVideo.targetTotalSeconds}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.longVideo.targetTotalSeconds = Number(event.target.value);
                              })
                            }
                          />
                        </label>
                        <label>
                          Segment length (s)
                          <input
                            type="number"
                            min={4}
                            max={12}
                            value={draft.longVideo.chunkSeconds}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.longVideo.chunkSeconds = Number(event.target.value);
                              })
                            }
                          />
                        </label>
                        <label>
                          Prompt mode
                          <select
                            value={draft.longVideo.promptMode}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.longVideo.promptMode = event.target.value as "same" | "progressive";
                              })
                            }
                          >
                            <option value="same">Same prompt all segments</option>
                            <option value="progressive">Progressive prompts</option>
                          </select>
                        </label>
                        <label className="toggle-row">
                          <input
                            type="checkbox"
                            checked={draft.longVideo.autoContinue}
                            onChange={(event) =>
                              setDraftMutator((target) => {
                                target.longVideo.autoContinue = event.target.checked;
                              })
                            }
                          />
                          Auto-continue from previous segment
                        </label>
                      </div>

                      {draft.longVideo.promptMode === "progressive" && (
                        <div className="form-grid two">
                          {Array.from({ length: 6 }).map((_, index) => (
                            <label key={index}>
                              Scene {index + 1}
                              <input
                                value={draft.longVideo.progressivePrompts[index] ?? ""}
                                onChange={(event) =>
                                  setDraftMutator((target) => {
                                    target.longVideo.progressivePrompts[index] = event.target.value;
                                  })
                                }
                              />
                            </label>
                          ))}
                        </div>
                      )}

                      <div className="row wrap">
                        <button className="btn" onClick={autoSegmentCurrentDraft}>
                          Auto-segment timeline
                        </button>
                        <button className="btn accent" onClick={() => void generateLongVideo()} disabled={!canRunProviderActions()}>
                          Generate {draft.longVideo.targetTotalSeconds}s
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                <section className="panel-card">
                  <div className="panel-head">
                    <h2>Storyboard / Script Pipeline</h2>
                    <button className="btn tiny" onClick={() => toggleSection("storyboard")}>
                      {openSections.storyboard ? "Hide" : "Show"}
                    </button>
                  </div>
                  {openSections.storyboard && (
                    <div className="panel-body">
                      <label>
                        Script
                        <textarea
                          value={scriptInput}
                          onChange={(event) => setScriptInput(event.target.value)}
                          placeholder="Paste script. Use blank lines between scenes."
                        />
                      </label>
                      <div className="row wrap">
                        <button className="btn" onClick={() => void runStoryboard()}>
                          Generate storyboard
                        </button>
                        <button className="btn" onClick={() => void runScriptPipeline()}>
                          Build progressive timeline
                        </button>
                      </div>
                      {storyboardScenes.length > 0 && (
                        <div className="storyboard-grid">
                          {storyboardScenes.map((scene) => (
                            <article key={scene.title}>
                              <h4>{scene.title}</h4>
                              <p>{scene.prompt}</p>
                              <small>{scene.seconds}s</small>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </div>

              <div className="preview-column">
                <section className="panel-card preview-spotlight">
                  <div className="panel-head">
                    <h2>Preview</h2>
                    <div className="row">
                      <select value={previewVideo?.id ?? ""} onChange={(event) => setPreviewVideoId(event.target.value)}>
                        {projectVideos.map((video) => (
                          <option key={video.id} value={video.id}>
                            {video.id.slice(-8)} · {video.model}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {previewVideo ? (
                    <div className="panel-body">
                      <video key={previewVideo.id} controls src={previewVideo.downloadUrl} className="preview-video" />
                      <p className="subtle-text">
                        {previewVideo.model} · {previewVideo.seconds}s · {previewVideo.size}
                      </p>
                      <p className="preview-prompt">{previewVideo.prompt}</p>
                      <div className="row wrap">
                        <a className="btn" href={`/api/videos/${previewVideo.id}/download?variant=video`} target="_blank" rel="noreferrer">
                          MP4
                        </a>
                        <a className="btn" href={`/api/videos/${previewVideo.id}/download?variant=thumbnail`} target="_blank" rel="noreferrer">
                          Thumbnail
                        </a>
                        <a className="btn" href={`/api/videos/${previewVideo.id}/download?variant=spritesheet`} target="_blank" rel="noreferrer">
                          Spritesheet
                        </a>
                        <a className="btn" href={`/api/videos/${previewVideo.id}/download?variant=last_frame`} target="_blank" rel="noreferrer">
                          Last frame
                        </a>
                      </div>
                    </div>
                  ) : (
                    <div className="panel-body">
                      <div className="empty-box">No preview available. Start a render from Compose.</div>
                    </div>
                  )}
                </section>

                <section className="panel-card">
                  <div className="panel-head">
                    <h2>Original vs Remix</h2>
                  </div>
                  <div className="panel-body">
                    <div className="compare-grid">
                      <article>
                        <h4>Original</h4>
                        {remixSource ? (
                          <video controls src={remixSource.downloadUrl} className="mini-video" />
                        ) : (
                          <div className="empty-box">Select source</div>
                        )}
                      </article>
                      <article>
                        <h4>Latest Remix</h4>
                        {remixChildren[0] ? (
                          <video controls src={remixChildren[0].downloadUrl} className="mini-video" />
                        ) : (
                          <div className="empty-box">No remix yet</div>
                        )}
                      </article>
                    </div>
                  </div>
                </section>

                <section className="panel-card">
                  <div className="panel-head">
                    <h2>Quick queue insights</h2>
                    <button className="btn tiny" onClick={() => toggleSection("queueInsights")}>
                      {openSections.queueInsights ? "Hide" : "Show"}
                    </button>
                  </div>
                  {openSections.queueInsights && (
                    <div className="panel-body">
                      <div className="metrics">
                        <div>
                          <strong>{progressStats.active}</strong>
                          <span>Processing</span>
                        </div>
                        <div>
                          <strong>{progressStats.queued}</strong>
                          <span>Queued</span>
                        </div>
                        <div>
                          <strong>{progressStats.completed}</strong>
                          <span>Completed</span>
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {activeView === "queue" && (
            <div className="queue-view">
              <section className="panel-card">
                <div className="panel-head">
                  <h2>Job Queue</h2>
                  <div className="chip-row">
                    <button className={`chip ${queueFilter === "all" ? "active" : ""}`} onClick={() => setQueueFilter("all")}>
                      All
                    </button>
                    <button className={`chip ${queueFilter === "active" ? "active" : ""}`} onClick={() => setQueueFilter("active")}>
                      Active
                    </button>
                    <button className={`chip ${queueFilter === "failed" ? "active" : ""}`} onClick={() => setQueueFilter("failed")}>
                      Failed
                    </button>
                    <button className={`chip ${queueFilter === "completed" ? "active" : ""}`} onClick={() => setQueueFilter("completed")}>
                      Completed
                    </button>
                  </div>
                </div>
                <div className="panel-body">
                  <div className="queue-list">
                    {queueItems.map((job) => (
                      <article key={job.id} className="queue-item">
                        <div className="queue-head">
                          <span>{job.id.slice(-8)}</span>
                          <span className={`badge ${jobTone(job.status)}`}>{job.status}</span>
                        </div>
                        <div className="subtle-text">
                          {job.type} · {job.request.model} · {job.request.seconds}s
                        </div>
                        <div className="progress-track">
                          <div className="progress-fill" style={{ width: `${job.progress}%` }} />
                        </div>
                        <div className="queue-sub">
                          <span>{job.progress}%</span>
                          <span>ETA {humanDuration(Math.max(0, job.etaSeconds))}</span>
                          <span>{job.queuePosition > 0 ? `Q#${job.queuePosition}` : "running"}</span>
                        </div>
                        {job.errorMessage && <div className="error-text">{job.errorMessage}</div>}
                        <div className="row wrap">
                          {(job.status === "queued" || job.status === "processing") && (
                            <button className="btn danger" onClick={() => void cancelJob(job.id)}>
                              Cancel
                            </button>
                          )}
                          {(job.status === "failed" || job.status === "canceled") && (
                            <button className="btn" onClick={() => void retryJob(job.id, job.type)}>
                              Retry
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              </section>

              <section className="panel-card">
                <div className="panel-head">
                  <h2>Recent Notifications</h2>
                  <button className="btn tiny" onClick={() => toggleSection("notifications")}>
                    {openSections.notifications ? "Hide" : "Show"}
                  </button>
                </div>
                {openSections.notifications && (
                  <div className="panel-body">
                    <div className="history-list">
                      {state.notifications.slice(0, 10).map((note) => (
                        <div key={note.id} className={`note ${note.level}`}>
                          <strong>{note.title}</strong>
                          <span>{note.message}</span>
                          <small>{formatDateTime(note.createdAt)}</small>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}

          {activeView === "timeline" && (
            <section className="panel-card timeline-panel">
              <div className="panel-head">
                <h2>Timeline Editor</h2>
                <div className="row wrap">
                  <button className="btn" onClick={() => void autoSegmentCurrentDraft()}>
                    Auto-segment
                  </button>
                  <button className="btn" onClick={() => void persistTimelineNow()}>
                    Save timeline
                  </button>
                  <button className="btn accent" onClick={() => void stitchTimeline()}>
                    Stitch export
                  </button>
                </div>
              </div>
              <div className="panel-body">
                <div className="timeline-track">
                  {draft.timeline
                    .slice()
                    .sort((a, b) => a.orderIndex - b.orderIndex)
                    .map((clip) => {
                      const segment = draft.segments.find((entry) => entry.id === clip.segmentId);
                      const clipVideo = projectVideos.find((video) => video.id === clip.videoId);

                      return (
                        <article
                          key={clip.id}
                          className="timeline-clip"
                          draggable
                          onDragStart={() => setDraggingClipId(clip.id)}
                          onDragOver={(event: DragEvent<HTMLElement>) => event.preventDefault()}
                          onDrop={() => {
                            if (draggingClipId) {
                              reorderTimeline(draggingClipId, clip.id);
                              setDraggingClipId("");
                            }
                          }}
                        >
                          <div className="clip-head">
                            <strong>{clip.label}</strong>
                            <span>{segment?.status ?? "queued"}</span>
                          </div>
                          <label>
                            Rename
                            <input
                              value={clip.label}
                              onChange={(event) =>
                                setDraftMutator((target) => {
                                  const entry = target.timeline.find((item) => item.id === clip.id);
                                  if (entry) {
                                    entry.label = event.target.value;
                                  }

                                  const segmentToRename = target.segments.find((item) => item.id === clip.segmentId);
                                  if (segmentToRename) {
                                    segmentToRename.name = event.target.value;
                                  }
                                })
                              }
                            />
                          </label>
                          <div className="form-grid two">
                            <label>
                              Trim start
                              <input
                                type="number"
                                min={0}
                                value={clip.trimStart}
                                onChange={(event) =>
                                  setDraftMutator((target) => {
                                    const entry = target.timeline.find((item) => item.id === clip.id);
                                    if (entry) {
                                      entry.trimStart = Number(event.target.value);
                                    }
                                  })
                                }
                              />
                            </label>
                            <label>
                              Trim end
                              <input
                                type="number"
                                min={0}
                                value={clip.trimEnd}
                                onChange={(event) =>
                                  setDraftMutator((target) => {
                                    const entry = target.timeline.find((item) => item.id === clip.id);
                                    if (entry) {
                                      entry.trimEnd = Number(event.target.value);
                                    }
                                  })
                                }
                              />
                            </label>
                          </div>
                          <label>
                            Replace video
                            <select
                              value={clip.videoId ?? ""}
                              onChange={(event) =>
                                setDraftMutator((target) => {
                                  const entry = target.timeline.find((item) => item.id === clip.id);
                                  if (entry) {
                                    entry.videoId = event.target.value || undefined;
                                  }

                                  const segmentToUpdate = target.segments.find((item) => item.id === clip.segmentId);
                                  if (segmentToUpdate) {
                                    segmentToUpdate.videoId = event.target.value || undefined;
                                    segmentToUpdate.status = event.target.value ? "completed" : "queued";
                                  }
                                })
                              }
                            >
                              <option value="">No clip assigned</option>
                              {projectVideos.map((video) => (
                                <option key={video.id} value={video.id}>
                                  {video.id.slice(-8)} · {video.model}
                                </option>
                              ))}
                            </select>
                          </label>
                          {clipVideo?.thumbnailUrl && <img src={clipVideo.thumbnailUrl} alt={clip.label} className="timeline-thumb" />}
                          <button className="btn danger" onClick={() => removeTimelineClip(clip.id)}>
                            Delete segment
                          </button>
                        </article>
                      );
                    })}
                </div>
              </div>
            </section>
          )}

          {activeView === "library" && (
            <div className="library-view">
              <section className="panel-card">
                <div className="panel-head">
                  <h2>Video Library</h2>
                  <div className="chip-row">
                    <button className={`chip ${libraryFilter === "all" ? "active" : ""}`} onClick={() => setLibraryFilter("all")}>
                      All
                    </button>
                    <button className={`chip ${libraryFilter === "base" ? "active" : ""}`} onClick={() => setLibraryFilter("base")}>
                      Base
                    </button>
                    <button className={`chip ${libraryFilter === "remix" ? "active" : ""}`} onClick={() => setLibraryFilter("remix")}>
                      Remix
                    </button>
                    <button className={`chip ${libraryFilter === "stitched" ? "active" : ""}`} onClick={() => setLibraryFilter("stitched")}>
                      Stitched
                    </button>
                  </div>
                </div>
                <div className="panel-body">
                  <div className="row">
                    <input
                      value={librarySearch}
                      onChange={(event) => setLibrarySearch(event.target.value)}
                      placeholder="Search by id, prompt, model"
                    />
                  </div>
                  <div className="library-grid">
                    {libraryItems.map((video) => (
                      <article key={video.id} className="video-card">
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={selectedLibraryItems.includes(video.id)}
                            onChange={(event) => {
                              if (event.target.checked) {
                                setSelectedLibraryItems((current) => Array.from(new Set([...current, video.id])));
                              } else {
                                setSelectedLibraryItems((current) => current.filter((id) => id !== video.id));
                              }
                            }}
                          />
                          Select
                        </label>
                        <img src={video.thumbnailUrl ?? video.downloadUrl} alt={video.id} className="thumb" />
                        <div className="meta-lines">
                          <strong>{video.id.slice(-8)}</strong>
                          <span>{video.seconds}s</span>
                          <span>{video.model}</span>
                          <span>{formatDateTime(video.createdAt)}</span>
                        </div>
                        <div className="tag-row">
                          {video.tags.map((tag) => (
                            <span key={tag} className="tag">
                              {tag}
                            </span>
                          ))}
                        </div>
                        <div className="row wrap">
                          <button className="btn" onClick={() => setPreviewVideoId(video.id)}>
                            Preview
                          </button>
                          <a className="btn" href={`/api/videos/${video.id}/download?variant=video`} target="_blank" rel="noreferrer">
                            Download
                          </a>
                          <button className="btn" onClick={() => addVideoToTimeline(video.id)}>
                            Add timeline
                          </button>
                          <button className="btn danger" onClick={() => void deleteVideo(video)}>
                            Delete
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              </section>

              <section className="panel-card">
                <div className="panel-head">
                  <h2>Storage Management</h2>
                </div>
                <div className="panel-body">
                  <div className="row wrap">
                    <button className="btn" onClick={() => void archiveSelected()}>
                      Archive selected locally
                    </button>
                    <button className="btn danger" onClick={() => void pruneStorage()}>
                      Prune storage
                    </button>
                  </div>
                  <label className="toggle-row">
                    <input
                      type="checkbox"
                      checked={pruneOptions.onlyUnused}
                      onChange={(event) =>
                        setPruneOptions((current) => ({
                          ...current,
                          onlyUnused: event.target.checked
                        }))
                      }
                    />
                    Delete only unused videos
                  </label>
                  <label className="toggle-row">
                    <input
                      type="checkbox"
                      checked={pruneOptions.removeFromProvider}
                      onChange={(event) =>
                        setPruneOptions((current) => ({
                          ...current,
                          removeFromProvider: event.target.checked
                        }))
                      }
                    />
                    Also delete from provider storage
                  </label>
                </div>
              </section>
            </div>
          )}

          {activeView === "settings" && (
            <div className="settings-view">
              <section className="panel-card">
                <div className="panel-head">
                  <h2>Notifications & Webhooks</h2>
                </div>
                <div className="panel-body form-grid two">
                  <label className="toggle-row">
                    <input
                      type="checkbox"
                      checked={state.settings.notifications.soundAlert}
                      onChange={(event) =>
                        setState((previous) =>
                          previous
                            ? {
                                ...previous,
                                settings: {
                                  ...previous.settings,
                                  notifications: {
                                    ...previous.settings.notifications,
                                    soundAlert: event.target.checked
                                  }
                                }
                              }
                            : previous
                        )
                      }
                    />
                    Sound alert
                  </label>
                  <label className="toggle-row">
                    <input
                      type="checkbox"
                      checked={state.settings.notifications.emailNotification}
                      onChange={(event) =>
                        setState((previous) =>
                          previous
                            ? {
                                ...previous,
                                settings: {
                                  ...previous.settings,
                                  notifications: {
                                    ...previous.settings.notifications,
                                    emailNotification: event.target.checked
                                  }
                                }
                              }
                            : previous
                        )
                      }
                    />
                    Email notification
                  </label>
                  <label>
                    Slack webhook
                    <input
                      value={state.settings.notifications.slackWebhookUrl}
                      onChange={(event) =>
                        setState((previous) =>
                          previous
                            ? {
                                ...previous,
                                settings: {
                                  ...previous.settings,
                                  notifications: {
                                    ...previous.settings.notifications,
                                    slackWebhookUrl: event.target.value
                                  }
                                }
                              }
                            : previous
                        )
                      }
                    />
                  </label>
                  <label>
                    Telegram webhook
                    <input
                      value={state.settings.notifications.telegramWebhookUrl}
                      onChange={(event) =>
                        setState((previous) =>
                          previous
                            ? {
                                ...previous,
                                settings: {
                                  ...previous.settings,
                                  notifications: {
                                    ...previous.settings.notifications,
                                    telegramWebhookUrl: event.target.value
                                  }
                                }
                              }
                            : previous
                        )
                      }
                    />
                  </label>
                </div>
                <div className="panel-body">
                  <button className="btn" onClick={() => void saveSettings()}>
                    Save notification settings
                  </button>
                </div>
              </section>

              <section className="panel-card">
                <div className="panel-head">
                  <h2>Advanced Settings</h2>
                </div>
                <div className="panel-body form-grid two">
                  <label>
                    Auto naming pattern
                    <input
                      value={state.settings.advanced.autoNamingPattern}
                      onChange={(event) =>
                        setState((previous) =>
                          previous
                            ? {
                                ...previous,
                                settings: {
                                  ...previous.settings,
                                  advanced: {
                                    ...previous.settings.advanced,
                                    autoNamingPattern: event.target.value
                                  }
                                }
                              }
                            : previous
                        )
                      }
                    />
                  </label>
                  <label>
                    Render priority
                    <select
                      value={state.settings.advanced.renderPriority}
                      onChange={(event) =>
                        setState((previous) =>
                          previous
                            ? {
                                ...previous,
                                settings: {
                                  ...previous.settings,
                                  advanced: {
                                    ...previous.settings.advanced,
                                    renderPriority: event.target.value as "low" | "normal" | "high"
                                  }
                                }
                              }
                            : previous
                        )
                      }
                    >
                      <option value="low">Low</option>
                      <option value="normal">Normal</option>
                      <option value="high">High</option>
                    </select>
                  </label>
                  <label className="toggle-row">
                    <input
                      type="checkbox"
                      checked={state.settings.advanced.safePromptValidator}
                      onChange={(event) =>
                        setState((previous) =>
                          previous
                            ? {
                                ...previous,
                                settings: {
                                  ...previous.settings,
                                  advanced: {
                                    ...previous.settings.advanced,
                                    safePromptValidator: event.target.checked
                                  }
                                }
                              }
                            : previous
                        )
                      }
                    />
                    Safe prompt validator
                  </label>
                </div>
                <div className="panel-body">
                  <button className="btn" onClick={() => void saveSettings()}>
                    Save advanced settings
                  </button>
                </div>
              </section>

              <section className="panel-card">
                <div className="panel-head">
                  <h2>Client-ready Export Defaults</h2>
                </div>
                <div className="panel-body form-grid two">
                  <label className="toggle-row">
                    <input
                      type="checkbox"
                      checked={draft.clientExport.watermarkEnabled}
                      onChange={(event) =>
                        setDraftMutator((target) => {
                          target.clientExport.watermarkEnabled = event.target.checked;
                        })
                      }
                    />
                    Watermark
                  </label>
                  <label>
                    Watermark text
                    <input
                      value={draft.clientExport.watermarkText}
                      onChange={(event) =>
                        setDraftMutator((target) => {
                          target.clientExport.watermarkText = event.target.value;
                        })
                      }
                    />
                  </label>
                  <label className="toggle-row">
                    <input
                      type="checkbox"
                      checked={draft.clientExport.brandingOverlayEnabled}
                      onChange={(event) =>
                        setDraftMutator((target) => {
                          target.clientExport.brandingOverlayEnabled = event.target.checked;
                        })
                      }
                    />
                    Branding overlay
                  </label>
                  <label>
                    Overlay text
                    <input
                      value={draft.clientExport.brandingOverlayText}
                      onChange={(event) =>
                        setDraftMutator((target) => {
                          target.clientExport.brandingOverlayText = event.target.value;
                        })
                      }
                    />
                  </label>
                  <label className="toggle-row">
                    <input
                      type="checkbox"
                      checked={draft.clientExport.subtitlesEnabled}
                      onChange={(event) =>
                        setDraftMutator((target) => {
                          target.clientExport.subtitlesEnabled = event.target.checked;
                        })
                      }
                    />
                    Subtitles
                  </label>
                  <label className="toggle-row">
                    <input
                      type="checkbox"
                      checked={draft.clientExport.backgroundMusicEnabled}
                      onChange={(event) =>
                        setDraftMutator((target) => {
                          target.clientExport.backgroundMusicEnabled = event.target.checked;
                        })
                      }
                    />
                    Background music
                  </label>
                </div>
              </section>

              <section className="panel-card">
                <div className="panel-head">
                  <h2>Version History</h2>
                  <button className="btn" onClick={() => void createVersionSnapshot()}>
                    Snapshot
                  </button>
                </div>
                <div className="panel-body history-list">
                  {draft.versions.slice(0, 10).map((version) => (
                    <div key={version.id} className="version-item">
                      <div>
                        <strong>{version.label}</strong>
                        <small>{formatDateTime(version.createdAt)}</small>
                      </div>
                      <button className="btn" onClick={() => void restoreVersion(version.id)}>
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </section>

        <aside className="activity-rail">
          <section className="panel-card">
            <div className="panel-head">
              <h2>Live Queue</h2>
            </div>
            <div className="panel-body">
              <div className="metrics">
                <div>
                  <strong>{progressStats.active}</strong>
                  <span>Processing</span>
                </div>
                <div>
                  <strong>{progressStats.queued}</strong>
                  <span>Queued</span>
                </div>
                <div>
                  <strong>{progressStats.completed}</strong>
                  <span>Completed</span>
                </div>
              </div>
              <div className="chip-row">
                <button className={`chip ${queueFilter === "all" ? "active" : ""}`} onClick={() => setQueueFilter("all")}>
                  All
                </button>
                <button className={`chip ${queueFilter === "active" ? "active" : ""}`} onClick={() => setQueueFilter("active")}>
                  Active
                </button>
                <button className={`chip ${queueFilter === "failed" ? "active" : ""}`} onClick={() => setQueueFilter("failed")}>
                  Failed
                </button>
                <button className={`chip ${queueFilter === "completed" ? "active" : ""}`} onClick={() => setQueueFilter("completed")}>
                  Completed
                </button>
              </div>
              <div className="queue-list activity-list">
                {queueItems.slice(0, 12).map((job) => (
                  <article key={job.id} className="queue-item">
                    <div className="queue-head">
                      <span>{job.id.slice(-8)}</span>
                      <span className={`badge ${jobTone(job.status)}`}>{job.status}</span>
                    </div>
                    <div className="subtle-text">
                      {job.type} · {job.request.model} · {job.request.seconds}s
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${job.progress}%` }} />
                    </div>
                    <div className="queue-sub">
                      <span>{job.progress}%</span>
                      <span>ETA {humanDuration(Math.max(0, job.etaSeconds))}</span>
                      <span>{job.queuePosition > 0 ? `Q#${job.queuePosition}` : "running"}</span>
                    </div>
                    {job.errorMessage && <div className="error-text">{job.errorMessage}</div>}
                    <div className="row wrap">
                      {(job.status === "queued" || job.status === "processing") && (
                        <button className="btn danger" onClick={() => void cancelJob(job.id)}>
                          Cancel
                        </button>
                      )}
                      {(job.status === "failed" || job.status === "canceled") && (
                        <button className="btn" onClick={() => void retryJob(job.id, job.type)}>
                          Retry
                        </button>
                      )}
                    </div>
                  </article>
                ))}
                {queueItems.length === 0 && <div className="empty-box">No jobs yet. Generate from Render Setup.</div>}
              </div>
            </div>
          </section>

          <section className="panel-card">
            <div className="panel-head">
              <h2>Notifications</h2>
              <button className="btn tiny" onClick={() => toggleSection("notifications")}>
                {openSections.notifications ? "Hide" : "Show"}
              </button>
            </div>
            {openSections.notifications && (
              <div className="panel-body">
                <div className="history-list activity-list">
                  {state.notifications.slice(0, 15).map((note) => (
                    <div key={note.id} className={`note ${note.level}`}>
                      <strong>{note.title}</strong>
                      <span>{note.message}</span>
                      <small>{formatDateTime(note.createdAt)}</small>
                    </div>
                  ))}
                  {state.notifications.length === 0 && <div className="empty-box">No notifications yet.</div>}
                </div>
              </div>
            )}
          </section>
        </aside>
      </section>

      {showApiKeyModal && (
        <div className="modal-backdrop" onClick={() => setShowApiKeyModal(false)}>
          <section className="modal-card" onClick={(event) => event.stopPropagation()}>
            <h3>Connect OpenAI API Key</h3>
            <p>
              Enter your own API key to run live Sora renders. The key is saved in an HTTP-only cookie for this browser session.
            </p>
            <label>
              API key
              <input
                type="password"
                value={apiKeyInput}
                onChange={(event) => setApiKeyInput(event.target.value)}
                placeholder="sk-..."
              />
            </label>
            <div className="row wrap">
              <button className="btn accent" onClick={() => void saveApiKey()} disabled={savingApiKey}>
                {savingApiKey ? "Saving..." : "Save key"}
              </button>
              <button className="btn" onClick={() => setShowApiKeyModal(false)}>
                Close
              </button>
            </div>
          </section>
        </div>
      )}

      {message && <div className={`toast ${message.type}`}>{message.text}</div>}
    </main>
  );
}
