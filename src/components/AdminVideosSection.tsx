import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  Plus,
  Save,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { api, formatFileSize } from '../lib/api.ts';
import type { ContentConfig, MenuItem, PublicSiteConfig, TutorialVideo } from '../types.ts';

interface AdminVideosSectionProps {
  token: string;
  content: ContentConfig;
  menu: MenuItem[];
  onSiteUpdated: (next: PublicSiteConfig) => void;
  onGoToMenu: () => void;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

export function AdminVideosSection({
  token,
  content,
  menu,
  onSiteUpdated,
  onGoToMenu,
  onNotify,
}: AdminVideosSectionProps) {
  const [videos, setVideos] = useState<TutorialVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);

  // Page header form
  const [headingDraft, setHeadingDraft] = useState(content.tutorialsHeading);
  const [subtitleDraft, setSubtitleDraft] = useState(content.tutorialsSubtitle);
  const [savingPageCopy, setSavingPageCopy] = useState(false);

  // New video upload form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [externalUrl, setExternalUrl] = useState('');
  const [sourceMode, setSourceMode] = useState<'upload' | 'url'>('upload');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [submittingVideo, setSubmittingVideo] = useState(false);

  // Inline editing state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    setHeadingDraft(content.tutorialsHeading);
    setSubtitleDraft(content.tutorialsSubtitle);
  }, [content.tutorialsHeading, content.tutorialsSubtitle]);

  const loadVideos = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.adminListVideos(token);
      setVideos(res.videos);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to load tutorial videos.');
    } finally {
      setLoading(false);
    }
  }, [token, onNotify]);

  useEffect(() => {
    void loadVideos();
  }, [loadVideos]);

  const tutorialPageUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/#tutorials` : '/#tutorials';

  const tutorialMenuItems = menu.filter((m) => m.slug === 'tutorials');
  const isShownToCustomers =
    tutorialMenuItems.length === 0 ||
    tutorialMenuItems.some((m) => m.showToCustomer !== false && !m.adminOnly);
  const isInHeaderOrFooter = tutorialMenuItems.some(
    (m) => m.showToCustomer !== false && !m.adminOnly && (m.showInHeader || m.showInFooter),
  );

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(tutorialPageUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      onNotify('err', 'Could not copy automatically. Please copy the URL manually.');
    }
  }

  async function handleSavePageCopy(e: FormEvent) {
    e.preventDefault();
    setSavingPageCopy(true);
    try {
      const res = await api.adminSaveContent(token, {
        ...content,
        tutorialsHeading: headingDraft.trim() || content.tutorialsHeading,
        tutorialsSubtitle: subtitleDraft.trim(),
      });
      onSiteUpdated(res.site);
      onNotify('ok', 'Tutorial page heading and description updated.');
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to save tutorial page text.');
    } finally {
      setSavingPageCopy(false);
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) return;
    if (file.size > 150 * 1024 * 1024) {
      onNotify('err', 'Video file must be smaller than 150 MB.');
      return;
    }
    setSelectedFile(file);
    if (!title.trim()) {
      const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
      setTitle(baseName);
    }
  }

  async function handleAddVideo(e: FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      onNotify('err', 'Please enter a video title.');
      return;
    }

    setSubmittingVideo(true);
    try {
      let videoUrl = '';
      let mimeType = 'video/mp4';
      let fileSizeBytes = 0;

      if (sourceMode === 'upload') {
        if (!selectedFile) {
          onNotify('err', 'Please choose a video file from your phone or computer.');
          setSubmittingVideo(false);
          return;
        }
        setUploadProgress(1);
        const uploaded = await api.adminUploadVideoFile(token, selectedFile, (pct) => {
          setUploadProgress(pct);
        });
        videoUrl = uploaded.url;
        mimeType = uploaded.mimeType;
        fileSizeBytes = uploaded.fileSizeBytes;
      } else {
        if (!/^https?:\/\/.+/.test(externalUrl.trim())) {
          onNotify('err', 'Enter a valid http:// or https:// video URL.');
          setSubmittingVideo(false);
          return;
        }
        videoUrl = externalUrl.trim();
      }

      const { video } = await api.adminCreateVideo(token, {
        title: cleanTitle,
        description: description.trim(),
        videoUrl,
        mimeType,
        fileSizeBytes,
        isPublished: true,
      });

      setVideos((prev) => [...prev, video]);
      setTitle('');
      setDescription('');
      setSelectedFile(null);
      setExternalUrl('');
      setUploadProgress(null);
      onNotify('ok', 'Tutorial video uploaded and published to your tutorial page.');
    } catch (err) {
      setUploadProgress(null);
      onNotify('err', err instanceof Error ? err.message : 'Failed to upload tutorial video.');
    } finally {
      setSubmittingVideo(false);
    }
  }

  async function handleTogglePublish(video: TutorialVideo) {
    try {
      const { video: updated } = await api.adminUpdateVideo(token, video.id, {
        isPublished: !video.isPublished,
      });
      setVideos((prev) => prev.map((v) => (v.id === video.id ? updated : v)));
      onNotify(
        'ok',
        updated.isPublished
          ? `"${updated.title}" is now visible to customers.`
          : `"${updated.title}" is now hidden from customers.`,
      );
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Could not update video visibility.');
    }
  }

  async function handleMoveVideo(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= videos.length) return;
    const copy = [...videos];
    const [removed] = copy.splice(index, 1);
    copy.splice(target, 0, removed);
    setVideos(copy);
    try {
      const res = await api.adminReorderVideos(
        token,
        copy.map((v) => v.id),
      );
      setVideos(res.videos);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Could not save video order.');
      void loadVideos();
    }
  }

  function startEdit(video: TutorialVideo) {
    setEditingId(video.id);
    setEditTitle(video.title);
    setEditDescription(video.description);
  }

  async function handleSaveEdit(id: number) {
    if (editTitle.trim().length < 2) {
      onNotify('err', 'Title must be at least 2 characters.');
      return;
    }
    setSavingEdit(true);
    try {
      const { video: updated } = await api.adminUpdateVideo(token, id, {
        title: editTitle.trim(),
        description: editDescription.trim(),
      });
      setVideos((prev) => prev.map((v) => (v.id === id ? updated : v)));
      setEditingId(null);
      onNotify('ok', 'Tutorial video details updated.');
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to update video details.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteVideo(video: TutorialVideo) {
    try {
      await api.adminDeleteVideo(token, video.id);
      setVideos((prev) => prev.filter((v) => v.id !== video.id));
      onNotify('ok', `Deleted "${video.title}".`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to delete video.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Direct Customer Link & Visibility Status */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">
              Customer Tutorial Page &amp; Client Area Link
            </h2>
            <p className="text-xs text-slate-500">
              Visible in your website menu and inside each paid merchant&apos;s Client Area.
              Videos stay locked until the customer signs in with a verified paid account.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 text-white px-3.5 py-2 text-xs font-semibold hover:bg-emerald-900 cursor-pointer"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copiedLink ? 'Link Copied' : 'Copy Customer Link'}</span>
            </button>
            <a
              href="/#tutorials"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Preview Page</span>
            </a>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs font-mono-tabular text-slate-700 break-all">
          {tutorialPageUrl}
        </div>

        {typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-') && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            Note: <span className="font-mono">ais-dev-</span> links are private developer preview
            links and return a Google 403 error to outside visitors. Share your public{' '}
            <strong>Shared App URL</strong> (<span className="font-mono">ais-pre-...</span>) or
            deployed Netlify domain with customers.
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
          <div className="text-slate-600">
            Status:{' '}
            <span
              className={`font-semibold ${
                isShownToCustomers ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {!isShownToCustomers
                ? 'Hidden from customers (disabled in Menu)'
                : isInHeaderOrFooter
                  ? 'Visible in website menu & Client Area (paid customers only)'
                  : 'Accessible via Client Area & direct link only (unlisted from header/footer menu)'}
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToMenu}
            className="text-xs font-semibold text-emerald-800 hover:underline underline-offset-4 cursor-pointer"
          >
            Manage visibility in Menu Customizer
          </button>
        </div>
      </div>

      {/* Upload New Tutorial Video */}
      <form
        onSubmit={handleAddVideo}
        className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Upload New Tutorial Video</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload MP4, WebM, or MOV videos directly from your phone or computer (up to 150 MB).
              Customers can play them online or download them.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setSourceMode('upload')}
              className={`min-h-[34px] px-3 py-1 rounded-md font-medium cursor-pointer ${
                sourceMode === 'upload'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Upload File
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('url')}
              className={`min-h-[34px] px-3 py-1 rounded-md font-medium cursor-pointer ${
                sourceMode === 'url'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Video URL
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="videoTitle" className="block text-xs font-medium text-slate-700 mb-1">
              Video Title *
            </label>
            <input
              id="videoTitle"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Step 1: How to set up your store account"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          {sourceMode === 'upload' ? (
            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1">
                Video File (MP4, WebM, MOV) *
              </span>
              <label className="w-full min-h-[44px] flex items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer">
                <span className="truncate">
                  {selectedFile
                    ? `${selectedFile.name} (${formatFileSize(selectedFile.size)})`
                    : 'Choose video from phone or computer...'}
                </span>
                <Upload className="w-4 h-4 shrink-0 text-emerald-800" aria-hidden="true" />
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>
          ) : (
            <div>
              <label htmlFor="videoUrlInput" className="block text-xs font-medium text-slate-700 mb-1">
                Direct Video File URL (https://...) *
              </label>
              <input
                id="videoUrlInput"
                type="url"
                required={sourceMode === 'url'}
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="https://cdn.example.com/tutorial-1.mp4"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          )}
        </div>

        <div>
          <label htmlFor="videoDesc" className="block text-xs font-medium text-slate-700 mb-1">
            Short Instructions / Description (Optional)
          </label>
          <textarea
            id="videoDesc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Explain what this tutorial covers so customers know what to do after paying..."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
          />
        </div>

        {uploadProgress !== null && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-700">
              <span>Uploading video...</span>
              <span className="tabular-nums">{uploadProgress}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-emerald-700 transition-all duration-200"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submittingVideo}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 text-white px-5 py-2.5 text-sm font-semibold hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{submittingVideo ? 'Uploading & Publishing...' : 'Upload & Add Video'}</span>
        </button>
      </form>

      {/* Uploaded Videos List */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">
            Uploaded Tutorial Videos ({videos.length})
          </h2>
        </div>

        {loading ? (
          <div className="py-8 text-center text-sm text-slate-500">Loading videos...</div>
        ) : videos.length === 0 ? (
          <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 rounded-xl">
            <Video className="w-7 h-7 mx-auto text-slate-400" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-700">No tutorial videos uploaded yet</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Use the upload form above to add your first walkthrough video for customers.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {videos.map((video, idx) => {
              const isEditing = editingId === video.id;
              return (
                <div
                  key={video.id}
                  className={`rounded-xl border p-4 space-y-3 ${
                    video.isPublished
                      ? 'border-slate-200 bg-white'
                      : 'border-amber-200 bg-amber-50/40'
                  }`}
                >
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    <div className="lg:col-span-4 aspect-video rounded-lg overflow-hidden bg-slate-950">
                      <video
                        controls
                        playsInline
                        preload="metadata"
                        src={video.videoUrl}
                        className="w-full h-full object-contain"
                      />
                    </div>

                    <div className="lg:col-span-8 space-y-3">
                      {isEditing ? (
                        <div className="space-y-2.5">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium"
                          />
                          <textarea
                            rows={2}
                            value={editDescription}
                            onChange={(e) => setEditDescription(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => handleSaveEdit(video.id)}
                              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 text-white px-3.5 py-1.5 text-xs font-semibold hover:bg-emerald-900 cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{savingEdit ? 'Saving...' : 'Save'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="min-h-[36px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                <span className="font-semibold text-emerald-800">
                                  #{idx + 1}
                                </span>
                                {!video.isPublished && (
                                  <span className="font-semibold text-amber-700">
                                    Hidden from customers
                                  </span>
                                )}
                                {video.fileSizeBytes > 0 && (
                                  <span className="tabular-nums">
                                    · {formatFileSize(video.fileSizeBytes)}
                                  </span>
                                )}
                              </div>
                              <h3 className="text-sm sm:text-base font-bold text-slate-900 mt-0.5">
                                {video.title}
                              </h3>
                            </div>
                          </div>

                          {video.description && (
                            <p className="text-xs sm:text-sm text-slate-600 whitespace-pre-line">
                              {video.description}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => startEdit(video)}
                              className="min-h-[36px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              Edit Details
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTogglePublish(video)}
                              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              {video.isPublished ? (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Hide Video</span>
                                </>
                              ) : (
                                <>
                                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Show Video</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveVideo(idx, -1)}
                              aria-label={`Move ${video.title} up`}
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === videos.length - 1}
                              onClick={() => handleMoveVideo(idx, 1)}
                              aria-label={`Move ${video.title} down`}
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteVideo(video)}
                              aria-label={`Delete ${video.title}`}
                              className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Customize Tutorials Page Heading & Subtitle */}
      <form
        onSubmit={handleSavePageCopy}
        className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4"
      >
        <h2 className="text-base font-bold text-slate-900">Tutorial Page Heading & Message</h2>
        <div>
          <label htmlFor="tutorialsHeading" className="block text-xs font-medium text-slate-700 mb-1">
            Page Heading
          </label>
          <input
            id="tutorialsHeading"
            type="text"
            required
            value={headingDraft}
            onChange={(e) => setHeadingDraft(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
          />
        </div>
        <div>
          <label
            htmlFor="tutorialsSubtitle"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Welcome Instructions
          </label>
          <textarea
            id="tutorialsSubtitle"
            rows={2}
            value={subtitleDraft}
            onChange={(e) => setSubtitleDraft(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={savingPageCopy}
          className="min-h-[42px] rounded-xl bg-emerald-800 text-white px-5 py-2 text-xs sm:text-sm font-semibold hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
        >
          {savingPageCopy ? 'Saving...' : 'Save Page Text'}
        </button>
      </form>
    </div>
  );
}
