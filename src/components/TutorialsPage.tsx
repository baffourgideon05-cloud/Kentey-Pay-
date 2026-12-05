import { ArrowLeft, Download, ExternalLink, PlayCircle, Video } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, formatFileSize } from '../lib/api.ts';
import type { ContentConfig, ThemeConfig, TutorialVideo } from '../types.ts';

interface TutorialsPageProps {
  content: ContentConfig;
  theme: ThemeConfig;
  createAccountLink: string;
  pageEnabled: boolean;
  onBackHome: () => void;
}

function buildDownloadHref(video: TutorialVideo): string {
  if (video.videoUrl.startsWith('/api/videos/stream/')) {
    const safeName = video.title.replace(/[^a-zA-Z0-9._ -]/g, '').trim();
    const qs = new URLSearchParams({ download: '1' });
    if (safeName) qs.set('name', safeName);
    return `${video.videoUrl}?${qs.toString()}`;
  }
  return video.videoUrl;
}

export function TutorialsPage({
  content,
  theme,
  createAccountLink,
  pageEnabled,
  onBackHome,
}: TutorialsPageProps) {
  const [videos, setVideos] = useState<TutorialVideo[]>([]);
  const [serverVisible, setServerVisible] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pageEnabled) {
      setServerVisible(false);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getTutorials()
      .then((res) => {
        if (cancelled) return;
        setServerVisible(res.visible);
        setVideos(res.videos);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not load tutorial videos.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pageEnabled]);

  if (!pageEnabled || !serverVisible) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-14">
        <div
          className="rounded-2xl border p-6 sm:p-8 text-center space-y-4"
          style={{
            backgroundColor: theme.surfaceColor,
            borderColor: 'rgba(20, 23, 26, 0.1)',
          }}
        >
          <h1 className="text-2xl font-bold tracking-tight">Page Currently Unavailable</h1>
          <p className="text-sm leading-relaxed" style={{ color: theme.mutedTextColor }}>
            This page is not currently shown to customers. Please check back later or return to the
            home page.
          </p>
          <button
            type="button"
            onClick={onBackHome}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
            style={{
              backgroundColor: theme.buttonColor,
              color: theme.buttonTextColor,
            }}
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Home</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      {/* Header Banner */}
      <div
        className="rounded-2xl border p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6"
        style={{
          backgroundColor: theme.surfaceColor,
          borderColor: 'rgba(20, 23, 26, 0.1)',
        }}
      >
        <div className="space-y-2 max-w-2xl">
          <div
            className="inline-flex items-center gap-2 text-xs font-semibold"
            style={{ color: theme.primaryColor }}
          >
            <PlayCircle className="w-4 h-4" aria-hidden="true" />
            <span>Customer Video Guide</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight [text-wrap:balance]">
            {content.tutorialsHeading}
          </h1>
          <p className="text-sm sm:text-base leading-relaxed" style={{ color: theme.mutedTextColor }}>
            {content.tutorialsSubtitle}
          </p>
        </div>

        {createAccountLink && (
          <a
            href={createAccountLink}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 transition-opacity hover:opacity-95"
            style={{
              backgroundColor: theme.buttonColor,
              color: theme.buttonTextColor,
            }}
          >
            <span>Open Store Setup</span>
            <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
          </a>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="rounded-2xl border p-5 space-y-4 animate-pulse"
              style={{
                backgroundColor: theme.surfaceColor,
                borderColor: 'rgba(20, 23, 26, 0.08)',
              }}
            >
              <div className="aspect-video rounded-xl bg-black/10" />
              <div className="h-5 w-2/3 rounded bg-black/10" />
              <div className="h-4 w-full rounded bg-black/5" />
            </div>
          ))}
        </div>
      ) : videos.length === 0 ? (
        <div
          className="rounded-2xl border p-10 text-center space-y-3"
          style={{
            backgroundColor: theme.surfaceColor,
            borderColor: 'rgba(20, 23, 26, 0.1)',
          }}
        >
          <Video
            className="w-8 h-8 mx-auto opacity-70"
            style={{ color: theme.primaryColor }}
            aria-hidden="true"
          />
          <h2 className="text-lg font-bold">Tutorial videos coming soon</h2>
          <p className="text-sm max-w-md mx-auto" style={{ color: theme.mutedTextColor }}>
            Step-by-step setup videos have not been uploaded yet. Please check back shortly or
            reach out to support if you need help setting up your store.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {videos.map((video, idx) => {
            const downloadHref = buildDownloadHref(video);
            const sizeText = formatFileSize(video.fileSizeBytes);
            return (
              <article
                key={video.id}
                className="rounded-2xl border overflow-hidden flex flex-col"
                style={{
                  backgroundColor: theme.surfaceColor,
                  borderColor: 'rgba(20, 23, 26, 0.1)',
                }}
              >
                <div className="aspect-video bg-neutral-950 relative">
                  <video
                    controls
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-contain"
                    src={video.videoUrl}
                  >
                    Your browser does not support video playback. Use the Download button below to
                    watch on your device.
                  </video>
                </div>

                <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                      <span style={{ color: theme.primaryColor }}>
                        Tutorial {String(idx + 1).padStart(2, '0')}
                      </span>
                      {sizeText && (
                        <span className="tabular-nums" style={{ color: theme.mutedTextColor }}>
                          {sizeText}
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg font-bold tracking-tight">{video.title}</h2>
                    {video.description && (
                      <p
                        className="text-sm leading-relaxed whitespace-pre-line"
                        style={{ color: theme.mutedTextColor }}
                      >
                        {video.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-black/10 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs" style={{ color: theme.mutedTextColor }}>
                      Watch online or save offline
                    </span>
                    <a
                      href={downloadHref}
                      download
                      target={video.videoUrl.startsWith('http') ? '_blank' : undefined}
                      rel={video.videoUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-black/15 px-4 py-2 text-xs sm:text-sm font-semibold hover:bg-black/5 transition-colors"
                      style={{ color: theme.textColor }}
                    >
                      <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Download Video</span>
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
