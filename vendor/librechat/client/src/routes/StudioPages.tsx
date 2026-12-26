import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Box, FolderPlus, Layers, MessageSquare, BookOpen, ShieldCheck } from 'lucide-react';

interface ProjectItem {
  id: string;
  name: string;
  description: string | null;
  status: string;
  project_type: string | null;
  location: string | null;
  updated_at: string;
}

interface ArtifactItem {
  id: string;
  title: string;
  kind: string;
  summary: string | null;
  version: number;
  conversation_id: string | null;
  project_id: string | null;
  updated_at: string;
}

interface ConvoItem {
  id: string;
  title: string;
  model_id: string;
  updated_at: string;
}

export function StudioProjectsPage() {
  const { projectId } = useParams<{ projectId?: string }>();
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [detail, setDetail] = useState<{
    project: ProjectItem;
    conversations: ConvoItem[];
    artifacts: ArtifactItem[];
  } | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    if (projectId) {
      fetch(`/api/librechat-fe/projects/${projectId}`, { credentials: 'include' })
        .then((r) => r.json())
        .then((data) => {
          if (!active) return;
          if (data.error) setError(data.error);
          else {
            setDetail(data);
            setEditName(data.project?.name ?? '');
            setEditDescription(data.project?.description ?? '');
          }
          setLoading(false);
        })
        .catch(() => {
          if (active) {
            setError('Failed to load project.');
            setLoading(false);
          }
        });
    } else {
      fetch('/api/librechat-fe/projects', { credentials: 'include' })
        .then((r) => r.json())
        .then((data) => {
          if (!active) return;
          setProjects(data.projects ?? []);
          setDetail(null);
          setLoading(false);
        })
        .catch(() => {
          if (active) {
            setError('Failed to load projects.');
            setLoading(false);
          }
        });
    }
    return () => {
      active = false;
    };
  }, [projectId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/librechat-fe/projects', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), description: description.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not create project.');
      } else if (data.project?.id) {
        setName('');
        setDescription('');
        navigate(`/c/projects/${data.project.id}`);
      }
    } catch {
      setError('Could not create project.');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !editName.trim()) return;
    setError(null);
    const res = await fetch(`/api/librechat-fe/projects/${projectId}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: editName.trim(), description: editDescription.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Failed to update project.');
      return;
    }
    setDetail((prev) => (prev ? { ...prev, project: data.project } : prev));
    setEditing(false);
  };

  const handleDelete = async () => {
    if (!projectId) return;
    const res = await fetch(`/api/librechat-fe/projects/${projectId}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      navigate('/c/projects');
    } else {
      setError('Failed to delete project.');
    }
  };

  if (projectId && detail) {
    return (
      <div className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-[#F7F6F0] px-4 py-6 text-[#1E2621] dark:bg-gray-800 dark:text-gray-100 sm:px-8">
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              to="/c/projects"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#27352D] hover:underline dark:text-gray-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All Projects
            </Link>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="rounded-lg border border-[rgba(39,53,45,0.2)] bg-white px-3 py-1.5 text-xs font-medium text-[#27352D]"
              >
                {editing ? 'Cancel Edit' : 'Rename / Edit'}
              </button>
              {confirmDelete ? (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white"
                >
                  Confirm Delete
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700"
                >
                  Delete Project
                </button>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-6 dark:border-gray-700 dark:bg-gray-900">
            {editing ? (
              <form onSubmit={handleUpdate} className="space-y-3">
                <input
                  type="text"
                  aria-label="Edit project name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  className="w-full rounded-lg border border-[rgba(39,53,45,0.2)] bg-[#F7F6F0] px-3 py-2 text-sm text-[#1E2621]"
                />
                <input
                  type="text"
                  aria-label="Edit project description"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  placeholder="Project description"
                  className="w-full rounded-lg border border-[rgba(39,53,45,0.2)] bg-[#F7F6F0] px-3 py-2 text-sm text-[#1E2621]"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#27352D] px-4 py-2 text-xs font-medium text-[#F7F6F0]"
                >
                  Save Project Changes
                </button>
              </form>
            ) : (
              <>
                <h1 className="studio-serif text-2xl font-normal text-[#1E2621] dark:text-gray-100">
                  {detail.project.name}
                </h1>
                {detail.project.description && (
                  <p className="mt-1.5 text-sm text-[#777B72]">{detail.project.description}</p>
                )}
              </>
            )}
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <section className="rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-5">
              <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#777B72]">
                <MessageSquare className="h-3.5 w-3.5" />
                Associated Conversations ({detail.conversations.length})
              </h2>
              {detail.conversations.length === 0 ? (
                <p className="text-xs text-[#777B72]">No conversations linked to this project yet.</p>
              ) : (
                <ul className="divide-y divide-[rgba(39,53,45,0.1)]">
                  {detail.conversations.map((c) => (
                    <li key={c.id} className="py-2.5">
                      <Link to={`/c/${c.id}`} className="text-sm font-medium text-[#27352D] hover:underline">
                        {c.title || 'Untitled conversation'}
                      </Link>
                      <p className="text-[11px] text-[#777B72]">{c.model_id}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-5">
              <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#777B72]">
                <Box className="h-3.5 w-3.5" />
                Associated Artifacts ({detail.artifacts.length})
              </h2>
              {detail.artifacts.length === 0 ? (
                <p className="text-xs text-[#777B72]">No artifacts saved in this project yet.</p>
              ) : (
                <ul className="divide-y divide-[rgba(39,53,45,0.1)]">
                  {detail.artifacts.map((a) => (
                    <li key={a.id} className="flex items-center justify-between py-2.5">
                      <Link to={`/c/artifacts/${a.id}`} className="text-sm font-medium text-[#27352D] hover:underline">
                        {a.title}
                      </Link>
                      <span className="rounded bg-[#F7F6F0] px-2 py-0.5 text-[11px] text-[#27352D]">
                        v{a.version}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-[#F7F6F0] px-4 py-6 text-[#1E2621] dark:bg-gray-800 dark:text-gray-100 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <h1 className="studio-serif text-2xl font-normal text-[#1E2621] dark:text-gray-100">Projects</h1>
          <p className="mt-1 text-xs text-[#777B72]">
            Organize architectural conversations, specifications, and deliverables by project.
          </p>
        </div>

        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#777B72]">
            <FolderPlus className="h-3.5 w-3.5" />
            Create Project
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              placeholder="Project name (e.g. Courtyard Villa)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="rounded-lg border border-[rgba(39,53,45,0.2)] bg-[#F7F6F0] px-3 py-2 text-sm text-[#1E2621]"
            />
            <input
              type="text"
              placeholder="Brief description (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="rounded-lg border border-[rgba(39,53,45,0.2)] bg-[#F7F6F0] px-3 py-2 text-sm text-[#1E2621]"
            />
          </div>
          {error && <p className="text-xs text-red-700">{error}</p>}
          <button
            type="submit"
            disabled={creating}
            className="rounded-lg bg-[#27352D] px-4 py-2 text-xs font-medium text-[#F7F6F0] hover:bg-[#1C2720] disabled:opacity-60"
          >
            {creating ? 'Creating...' : 'Create Project'}
          </button>
        </form>

        {loading ? (
          <p className="text-xs text-[#777B72]">Loading projects...</p>
        ) : projects.length === 0 ? (
          <div className="rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-8 text-center text-sm text-[#777B72]">
            No projects yet. Create your first architectural project above.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <Link
                key={p.id}
                to={`/c/projects/${p.id}`}
                className="flex flex-col justify-between rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-5 transition-colors hover:border-[#27352D]"
              >
                <div>
                  <h2 className="studio-serif text-lg font-normal text-[#1E2621]">{p.name}</h2>
                  {p.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-[#777B72]">{p.description}</p>
                  )}
                </div>
                <p className="mt-4 text-[11px] text-[#777B72]">
                  Updated {p.updated_at.slice(0, 10)}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function StudioArtifactsPage() {
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/librechat-fe/artifacts', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        setArtifacts(data.artifacts ?? []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <div className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-[#F7F6F0] px-4 py-6 text-[#1E2621] dark:bg-gray-800 dark:text-gray-100 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="studio-serif text-2xl font-normal text-[#1E2621] dark:text-gray-100">Artifacts</h1>
            <p className="mt-1 text-xs text-[#777B72]">
              Persisted 3D architectural deliverables, plans, sections, and revisions.
            </p>
          </div>
          <Link
            to="/c/new"
            className="rounded-lg bg-[#27352D] px-3.5 py-2 text-xs font-medium text-[#F7F6F0]"
          >
            New in Chat
          </Link>
        </div>

        {loading ? (
          <p className="text-xs text-[#777B72]">Loading artifacts...</p>
        ) : artifacts.length === 0 ? (
          <div className="rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-8 text-center text-sm text-[#777B72]">
            No artifacts saved yet. Ask Studio in Chat to design a building or 3D model.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {artifacts.map((art) => (
              <Link
                key={art.id}
                to={`/c/artifacts/${art.id}`}
                className="flex flex-col justify-between rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-5 transition-colors hover:border-[#27352D]"
              >
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="rounded bg-[#F7F6F0] px-2 py-0.5 text-[11px] font-medium text-[#27352D]">
                      {art.kind.replace('_', ' ')}
                    </span>
                    <span className="text-[11px] text-[#777B72]">v{art.version}</span>
                  </div>
                  <h2 className="studio-serif text-lg font-normal text-[#1E2621]">{art.title}</h2>
                  {art.summary && (
                    <p className="mt-1 line-clamp-2 text-xs text-[#777B72]">{art.summary}</p>
                  )}
                </div>
                <p className="mt-4 text-[11px] text-[#777B72]">
                  {art.updated_at.slice(0, 10)}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function StudioArtifactViewerPage() {
  const { artifactId } = useParams<{ artifactId: string }>();
  const [artifact, setArtifact] = useState<ArtifactItem | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!artifactId) return;
    fetch(`/api/librechat-fe/artifacts/${artifactId}`, { credentials: 'include' })
      .then((r) => {
        if (!r.ok) {
          setNotFound(true);
          return null;
        }
        return r.json();
      })
      .then((data) => {
        if (data?.artifact) setArtifact(data.artifact);
      })
      .catch(() => setNotFound(true));
  }, [artifactId]);

  if (notFound) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center bg-[#F7F6F0] p-6 text-center">
        <p className="studio-serif text-xl text-[#1E2621]">Artifact not found</p>
        <p className="mt-1 text-xs text-[#777B72]">The requested artifact does not exist or is inaccessible.</p>
        <Link to="/c/artifacts" className="mt-4 rounded-lg bg-[#27352D] px-4 py-2 text-xs font-medium text-[#F7F6F0]">
          Back to Artifacts
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-[#F7F6F0]">
      <div className="flex items-center justify-between border-b border-[rgba(39,53,45,0.14)] px-4 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/c/artifacts"
            className="inline-flex items-center gap-1 rounded-lg border border-[rgba(39,53,45,0.2)] bg-white px-2.5 py-1 text-xs font-medium text-[#27352D]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Artifacts
          </Link>
          <span className="truncate text-xs font-medium text-[#1E2621]">
            {artifact?.title ?? 'Architectural Presentation'}
          </span>
        </div>
        {artifact?.conversation_id && (
          <Link
            to={`/c/${artifact.conversation_id}`}
            className="inline-flex items-center gap-1 rounded-lg bg-[#27352D] px-3 py-1 text-xs font-medium text-[#F7F6F0]"
          >
            <MessageSquare className="h-3 w-3" />
            Open Chat
          </Link>
        )}
      </div>
      <iframe
        title="Studio Architectural Artifact Viewer"
        data-testid="librechat-artifact-viewer-frame"
        src={`/embed/artifacts/${artifactId}`}
        className="h-full w-full flex-1 border-0 bg-[#F7F6F0]"
      />
    </div>
  );
}

export function StudioCreationsPage() {
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/librechat-fe/artifacts', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        setArtifacts(data.artifacts ?? []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const filtered = kindFilter === 'all' ? artifacts : artifacts.filter((a) => a.kind === kindFilter);

  return (
    <div className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-[#F7F6F0] px-4 py-6 text-[#1E2621] dark:bg-gray-800 dark:text-gray-100 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="studio-serif text-2xl font-normal text-[#1E2621] dark:text-gray-100">Creations</h1>
            <p className="mt-1 text-xs text-[#777B72]">
              Saved 3D models, jury sheets, and architectural deliverables across Studio.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['all', '3d_model', 'sheet', 'palette', 'document'].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(k)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                  kindFilter === k
                    ? 'border-[#27352D] bg-[#27352D] text-[#F7F6F0]'
                    : 'border-[rgba(39,53,45,0.2)] bg-white text-[#27352D]'
                }`}
              >
                {k === 'all' ? 'All' : k.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-[#777B72]">Loading creations...</p>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-8 text-center text-sm text-[#777B72]">
            No creations found for this filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((art) => (
              <div
                key={art.id}
                className="flex flex-col justify-between rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-5"
              >
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 rounded bg-[#F7F6F0] px-2 py-0.5 text-[11px] font-medium text-[#27352D]">
                      <Layers className="h-3 w-3" />
                      {art.kind.replace('_', ' ')}
                    </span>
                    <span className="text-[11px] text-[#777B72]">v{art.version}</span>
                  </div>
                  <h2 className="studio-serif text-lg font-normal text-[#1E2621]">{art.title}</h2>
                </div>
                <div className="mt-4 flex items-center gap-3">
                  <Link
                    to={`/c/artifacts/${art.id}`}
                    className="text-xs font-medium text-[#27352D] hover:underline"
                  >
                    Open Presentation
                  </Link>
                  {art.kind === '3d_model' && (
                    <a
                      href={`/app/creations/${art.id}/sheet`}
                      className="text-xs text-[#777B72] hover:underline"
                    >
                      Jury Sheet
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function StudioReferencesPage() {
  const [rules, setRules] = useState<Array<{ id: string; ifcConcept: string; principle: string; guidance: string }>>([]);
  const [blueprints, setBlueprints] = useState<Array<{ id: string; typology: string; ifcClass: string; circulationPattern: string; structuralStrategy: string }>>([]);

  useEffect(() => {
    fetch('/api/librechat-fe/references', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        setRules(data.rules ?? []);
        setBlueprints(data.blueprints ?? []);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-[#F7F6F0] px-4 py-6 text-[#1E2621] dark:bg-gray-800 dark:text-gray-100 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <h1 className="studio-serif text-2xl font-normal text-[#1E2621] dark:text-gray-100">References</h1>
          <p className="mt-1 text-xs text-[#777B72]">
            Semantic BIM modelling rules and typological spatial blueprints used by Studio.
          </p>
        </div>

        <section className="rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-5">
          <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#777B72]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Semantic BIM Rules ({rules.length})
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {rules.map((r) => (
              <div key={r.id} className="rounded-xl border border-[rgba(39,53,45,0.1)] bg-[#F7F6F0] p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#777B72]">{r.ifcConcept}</p>
                <p className="mt-0.5 text-sm font-medium text-[#1E2621]">{r.principle}</p>
                <p className="mt-1 text-xs text-[#4A534C]">{r.guidance}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-5">
          <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#777B72]">
            <BookOpen className="h-3.5 w-3.5" />
            Typological Blueprints ({blueprints.length})
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {blueprints.map((bp) => (
              <div key={bp.id} className="rounded-xl border border-[rgba(39,53,45,0.1)] bg-[#F7F6F0] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#1E2621]">{bp.typology}</span>
                  <span className="rounded bg-white px-2 py-0.5 text-[10px] font-medium text-[#27352D]">
                    {bp.ifcClass}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#777B72]">{bp.circulationPattern}</p>
                <p className="mt-1.5 text-xs text-[#1E2621]">{bp.structuralStrategy}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export function StudioSettingsPage() {
  const [models, setModels] = useState<Array<{ displayName: string; supportedEfforts: string[]; defaultEffort: string }>>([]);
  const [scope, setScope] = useState<'global' | 'workspace' | 'conversation'>('global');
  const [modelName, setModelName] = useState('Sonnet 5.6');
  const [effort, setEffort] = useState('medium');
  const [displayName, setDisplayName] = useState('');
  const [units, setUnits] = useState<'metric' | 'imperial'>('metric');
  const [theme, setTheme] = useState<'light' | 'dark' | 'system'>('system');
  const [email, setEmail] = useState('');
  const [storageBytes, setStorageBytes] = useState(0);
  const [usageData, setUsageData] = useState<{
    feeConfig: { openrouterFeeRate: number; gstRate: number };
    summary: {
      requestCount: number;
      inputTokens: number;
      outputTokens: number;
      confirmedRealCostUsd: number;
      openrouterFeeUsd: number;
      gstUsd: number;
      totalUserCostUsd: number;
      unavailableCostCount: number;
    };
    history: Array<{
      requestId: string;
      model: string;
      status: string;
      inputTokens: number;
      outputTokens: number;
      realCostUsd: number | null;
      openrouterFeeUsd: number | null;
      gstUsd: number | null;
      totalUserCostUsd: number | null;
      costStatus: string;
      createdAt: string;
    }>;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch('/api/librechat-fe/models', { credentials: 'include' }).then((r) => r.json()),
      fetch('/api/librechat-fe/preferences', { credentials: 'include' }).then((r) => r.json()),
      fetch('/api/librechat-fe/settings', { credentials: 'include' }).then((r) => r.json()),
      fetch('/api/librechat-fe/usage', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([mData, pData, sData, uData]) => {
        setModels(mData.models ?? []);
        if (pData.modelName) setModelName(pData.modelName);
        if (pData.reasoningEffort) setEffort(pData.reasoningEffort);
        if (sData.email) setEmail(sData.email);
        if (sData.displayName) setDisplayName(sData.displayName);
        if (sData.units === 'imperial') setUnits('imperial');
        if (sData.theme === 'light' || sData.theme === 'dark' || sData.theme === 'system') {
          setTheme(sData.theme);
        }
        if (typeof sData.storageBytes === 'number') setStorageBytes(sData.storageBytes);
        if (uData?.summary) setUsageData(uData);
      })
      .catch(() => {});
  }, []);

  const savePreference = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const res = await fetch('/api/librechat-fe/preferences', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope, modelName, reasoningEffort: effort }),
    });
    const data = await res.json();
    setStatusMsg(res.ok ? `Saved ${scope} model preference (${modelName}, ${effort}).` : data.error || 'Failed to save preference.');
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const res = await fetch('/api/librechat-fe/settings', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName, units, theme }),
    });
    if (res.ok) {
      localStorage.setItem('color-theme', theme);
      const isDark =
        theme === 'dark' ||
        (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.classList.toggle('dark', isDark);
      setStatusMsg('Saved account profile & theme settings.');
    } else {
      setStatusMsg('Failed to save profile.');
    }
  };

  const activeModelObj = models.find((m) => m.displayName === modelName);
  const supportedEfforts = activeModelObj?.supportedEfforts ?? ['low', 'medium', 'high'];

  return (
    <div className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-[#F7F6F0] px-4 py-6 text-[#1E2621] dark:bg-gray-800 dark:text-gray-100 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="studio-serif text-2xl font-normal text-[#1E2621] dark:text-gray-100">Settings</h1>
          <p className="mt-1 text-xs text-[#777B72]">
            Model preferences (Priority: Conversation &gt; Workspace &gt; Global default), account, and budget controls.
          </p>
        </div>

        {statusMsg && (
          <div className="rounded-xl border border-[#27352D]/30 bg-white px-4 py-2.5 text-xs font-medium text-[#27352D]">
            {statusMsg}
          </div>
        )}

        <form onSubmit={savePreference} className="rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-5 space-y-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#777B72]">
            Model & Reasoning Preferences
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select
              aria-label="Preference scope"
              value={scope}
              onChange={(e) => setScope(e.target.value as 'global' | 'workspace' | 'conversation')}
              className="rounded-lg border border-[rgba(39,53,45,0.2)] bg-[#F7F6F0] px-3 py-2 text-xs"
            >
              <option value="global">Global Default</option>
              <option value="workspace">Workspace Override</option>
              <option value="conversation">Conversation Override</option>
            </select>
            <select
              aria-label="Model selection"
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              className="rounded-lg border border-[rgba(39,53,45,0.2)] bg-[#F7F6F0] px-3 py-2 text-xs"
            >
              {models.map((m) => (
                <option key={m.displayName} value={m.displayName}>
                  {m.displayName}
                </option>
              ))}
            </select>
            <select
              aria-label="Reasoning effort"
              value={effort}
              onChange={(e) => setEffort(e.target.value)}
              className="rounded-lg border border-[rgba(39,53,45,0.2)] bg-[#F7F6F0] px-3 py-2 text-xs"
            >
              {supportedEfforts.map((ef) => (
                <option key={ef} value={ef}>
                  {ef}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="rounded-lg bg-[#27352D] px-4 py-2 text-xs font-medium text-[#F7F6F0]">
            Save Model Preference
          </button>
        </form>

        <form onSubmit={saveProfile} className="rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-5 space-y-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#777B72]">
            Account & Units
          </h2>
          <p className="text-xs text-[#777B72]">Signed in as: {email || 'Studio User'}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              placeholder="Display name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="rounded-lg border border-[rgba(39,53,45,0.2)] bg-[#F7F6F0] px-3 py-2 text-xs"
            />
            <select
              aria-label="Measurement units"
              value={units}
              onChange={(e) => setUnits(e.target.value as 'metric' | 'imperial')}
              className="rounded-lg border border-[rgba(39,53,45,0.2)] bg-[#F7F6F0] px-3 py-2 text-xs"
            >
              <option value="metric">Metric (m / m²)</option>
              <option value="imperial">Imperial (ft / sq ft)</option>
            </select>
            <select
              aria-label="Theme preference"
              value={theme}
              onChange={(e) => setTheme(e.target.value as 'light' | 'dark' | 'system')}
              className="rounded-lg border border-[rgba(39,53,45,0.2)] bg-[#F7F6F0] px-3 py-2 text-xs"
            >
              <option value="system">System Theme</option>
              <option value="light">Light Theme</option>
              <option value="dark">Dark Theme</option>
            </select>
          </div>
          <button type="submit" className="rounded-lg bg-[#27352D] px-4 py-2 text-xs font-medium text-[#F7F6F0]">
            Save Profile
          </button>
        </form>

        <div
          data-testid="ai-usage-dashboard"
          className="rounded-2xl border border-[rgba(39,53,45,0.14)] bg-white p-5 space-y-3 dark:border-gray-700 dark:bg-gray-900"
        >
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#777B72]">
            AI Usage & Cost Breakdown
          </h2>
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-lg bg-[#F7F6F0] p-2.5 dark:bg-gray-800">
              <p className="text-[11px] text-[#777B72]">Input / Output Tokens</p>
              <p className="mt-0.5 font-medium">
                {usageData?.summary.inputTokens ?? 0} / {usageData?.summary.outputTokens ?? 0}
              </p>
            </div>
            <div className="rounded-lg bg-[#F7F6F0] p-2.5 dark:bg-gray-800">
              <p className="text-[11px] text-[#777B72]">Provider Cost</p>
              <p className="mt-0.5 font-medium">
                ${(usageData?.summary.confirmedRealCostUsd ?? 0).toFixed(6)}
              </p>
            </div>
            <div className="rounded-lg bg-[#F7F6F0] p-2.5 dark:bg-gray-800">
              <p className="text-[11px] text-[#777B72]">
                OpenRouter Fee ({Math.round((usageData?.feeConfig.openrouterFeeRate ?? 0.16) * 100)}%)
              </p>
              <p className="mt-0.5 font-medium">
                ${(usageData?.summary.openrouterFeeUsd ?? 0).toFixed(6)}
              </p>
            </div>
            <div className="rounded-lg bg-[#F7F6F0] p-2.5 dark:bg-gray-800">
              <p className="text-[11px] text-[#777B72]">
                GST ({Math.round((usageData?.feeConfig.gstRate ?? 0.18) * 100)}%)
              </p>
              <p className="mt-0.5 font-medium">
                ${(usageData?.summary.gstUsd ?? 0).toFixed(6)}
              </p>
            </div>
            <div className="rounded-lg bg-[#F7F6F0] p-2.5 dark:bg-gray-800">
              <p className="text-[11px] text-[#777B72]">Final User Amount</p>
              <p className="mt-0.5 font-semibold text-[#27352D] dark:text-emerald-300">
                ${(usageData?.summary.totalUserCostUsd ?? 0).toFixed(6)}
              </p>
            </div>
            <div className="rounded-lg bg-[#F7F6F0] p-2.5 dark:bg-gray-800">
              <p className="text-[11px] text-[#777B72]">Requests (Unpriced)</p>
              <p className="mt-0.5 font-medium">
                {usageData?.summary.requestCount ?? 0} ({usageData?.summary.unavailableCostCount ?? 0})
              </p>
            </div>
          </div>

          {usageData && usageData.history.length > 0 && (
            <div className="space-y-1.5 pt-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#777B72]">
                Usage History
              </h3>
              <ul className="divide-y divide-[rgba(39,53,45,0.1)] text-xs">
                {usageData.history.slice(0, 10).map((item) => (
                  <li key={item.requestId} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="truncate font-medium">
                      {item.model} · {item.status} ({item.costStatus})
                    </span>
                    <span className="shrink-0 text-[#777B72]">
                      {item.inputTokens}↑/{item.outputTokens}↓ ·{' '}
                      {item.totalUserCostUsd !== null
                        ? `$${item.totalUserCostUsd.toFixed(6)}`
                        : 'cost unavailable'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-[rgba(39,53,45,0.1)] pt-2.5 text-xs">
            <span className="text-[#777B72]">Storage used</span>
            <span className="font-medium">{(storageBytes / 1024).toFixed(1)} KB</span>
          </div>
          <div>
            <a
              href="/api/account/export"
              download
              className="inline-block rounded-lg border border-[rgba(39,53,45,0.2)] px-3 py-1.5 text-xs font-medium text-[#27352D] dark:text-gray-200"
            >
              Download Account Export
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
