import { ArrowRight, Check, FileCheck2, Film, Layers, Mic, ShieldCheck, Upload } from 'lucide-react';
import { DEFAULT_PLANS, STUDIO_VISUALS } from '../types/studio';
import { ZacmaLogo } from './ZacmaLogo';

interface LandingViewProps {
  onSignIn: () => void;
  signingIn: boolean;
  authError: string | null;
}

export function LandingView({ onSignIn, signingIn, authError }: LandingViewProps) {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Exact 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded">
            <ZacmaLogo />
          </a>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#workflow" className="hover:text-blue-800 transition-colors whitespace-nowrap shrink-0">Workflow</a>
            <a href="#visuals" className="hover:text-blue-800 transition-colors whitespace-nowrap shrink-0">Visual Library</a>
            <a href="#compliance" className="hover:text-blue-800 transition-colors whitespace-nowrap shrink-0">Compliance</a>
            <a href="#pricing" className="hover:text-blue-800 transition-colors whitespace-nowrap shrink-0">Pricing</a>
          </nav>
          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {signingIn ? 'Signing in...' : 'Sign in'}
          </button>
        </div>
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-blue-800 mb-4">
                Zacma Technology Group · video.zacmaa.net
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.1] headline-balance mb-5">
                Turn source videos into original social stories.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
                Upload an authorized video and Zacma AI Video Studio transcribes speech, maps key scenes, writes fresh narration, pairs original licensed visuals, and renders broadcast-ready exports for TikTok, Reels, Shorts, and YouTube.
              </p>

              {authError && (
                <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                  {authError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4 mb-8">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors disabled:opacity-60"
                >
                  <Upload className="w-4 h-4" />
                  {signingIn ? 'Opening Google Sign-In...' : 'Open Studio with Google'}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#workflow"
                  className="px-5 py-3 text-sm font-semibold text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 rounded-lg transition-colors"
                >
                  See workflow
                </a>
              </div>

              <div className="pt-6 border-t border-slate-200 text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span>Upload</span>
                <span aria-hidden="true">/</span>
                <span>Analyze</span>
                <span aria-hidden="true">/</span>
                <span>Regenerate</span>
                <span aria-hidden="true">/</span>
                <span>Preview</span>
                <span aria-hidden="true">/</span>
                <span>Download</span>
                <span aria-hidden="true">/</span>
                <span>Share</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[300px] lg:min-h-[420px] rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                <img
                  src="/src/assets/images/zacma_hero_studio_1797953738714.jpg"
                  alt="Zacma AI Video Studio production suite with calibrated timeline monitor"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent p-6">
                  <p className="text-sm font-semibold text-white">
                    Full-stack regeneration pipeline
                  </p>
                  <p className="text-xs text-slate-200 mt-1">
                    FFmpeg H.264 rendering · Gemini multimodal analysis · Licensed audio mixing
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width 4-column workflow strip below hero split */}
          <div id="workflow" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mt-14 pt-10 border-t border-slate-200">
            {[
              {
                num: '01.',
                icon: Upload,
                title: 'Chunked Upload & Probe',
                desc: 'Upload MP4, MOV, or WebM files with automatic resolution, duration, and audio inspection.',
              },
              {
                num: '02.',
                icon: Layers,
                title: 'Scene & Speech Analysis',
                desc: 'Extract speech transcripts, speaker notes, visual objects, and compliance flags for review.',
              },
              {
                num: '03.',
                icon: Mic,
                title: 'Script, Voice & Visuals',
                desc: 'Rewrite factual scripts, synthesize natural AI voiceover, and assign licensed scene assets.',
              },
              {
                num: '04.',
                icon: Film,
                title: 'Render & Social Export',
                desc: 'Produce MP4 exports, SRT subtitles, thumbnails, titles, captions, and hashtags.',
              },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <div key={step.num} className="space-y-2">
                  <div className="flex items-center gap-2 text-blue-800">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="font-mono text-xs font-medium tabular-nums">{step.num}</span>
                  </div>
                  <h3 className="font-display text-base font-semibold text-slate-900">{step.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{step.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Visual Library */}
        <section id="visuals" className="bg-slate-50 border-y border-slate-200 py-16">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-10">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 headline-balance mb-3">
                Original studio visual library
              </h2>
              <p className="text-sm sm:text-base text-slate-600">
                Every regenerated storyboard can pair your authorized media with curated Zacma original visuals built for crisp 16:9 widescreen and 9:16 vertical storytelling.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {STUDIO_VISUALS.map((asset) => (
                <figure key={asset.key} className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                  <div className="aspect-video bg-slate-100 overflow-hidden">
                    <img
                      src={asset.url}
                      alt={asset.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-300"
                    />
                  </div>
                  <figcaption className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{asset.label}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{asset.license}</p>
                    </div>
                    <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">{asset.aspect}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* Compliance Commitment */}
        <section id="compliance" className="max-w-7xl mx-auto px-6 py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <div className="inline-flex items-center gap-2 text-red-700 text-sm font-semibold mb-3">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Copyright & Content Compliance
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 headline-balance mb-4">
                Built for originality and clear licensing records.
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Zacma AI Video Studio never uses copyright-detection evasion techniques such as mirroring, pitch shifting, random cropping, or disguised speed changes, and never guarantees that any output is automatically copyright-free.
              </p>
            </div>
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6">
              {[
                {
                  title: 'Source Rights Verification',
                  desc: 'Creators explicitly confirm authorization for uploaded source videos before AI processing starts.',
                },
                {
                  title: 'Third-Party Review Flags',
                  desc: 'Automated analysis flags audible music, brand logos, or third-party footage requiring review or replacement.',
                },
                {
                  title: 'Synthesized Original Audio',
                  desc: 'Replace uncertain audio beds with clean royalty-free synthesized ambient tracks and new AI narration.',
                },
                {
                  title: 'Asset Licensing Ledger',
                  desc: 'Every visual, music bed, voiceover, subtitle, and brand logo is logged inside the project record.',
                },
              ].map((item) => (
                <div key={item.title} className="pt-4 border-t border-slate-200">
                  <div className="flex items-start gap-2.5">
                    <FileCheck2 className="w-4 h-4 text-blue-800 mt-0.5 shrink-0" />
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                      <p className="text-sm text-slate-600 mt-1 leading-relaxed">{item.desc}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Pricing Plans */}
        <section id="pricing" className="bg-slate-50 border-t border-slate-200 py-16">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-10">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 headline-balance mb-3">
                Straightforward production plans
              </h2>
              <p className="text-sm sm:text-base text-slate-600">
                All monthly credits, limits, and pricing tiers are configurable directly from the Zacma Admin Console.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {DEFAULT_PLANS.map((plan) => {
                const featured = plan.id === 'pro';
                return (
                  <div
                    key={plan.id}
                    className={`bg-white rounded-xl p-6 flex flex-col justify-between border ${
                      featured ? 'border-blue-800' : 'border-slate-200'
                    }`}
                  >
                    <div>
                      <h3 className="font-display text-lg font-bold text-slate-900">{plan.name}</h3>
                      <p className="text-xs text-slate-500 mt-1 min-h-[2.25rem]">{plan.tagline}</p>
                      <div className="mt-5 mb-6 flex items-baseline gap-1">
                        <span className="font-display text-3xl font-extrabold text-slate-900 tabular-nums">
                          ${plan.monthlyPrice}
                        </span>
                        <span className="text-xs text-slate-500">/ month</span>
                      </div>
                      <ul className="space-y-2.5 text-sm text-slate-700 border-t border-slate-100 pt-5">
                        <li className="flex items-center gap-2">
                          <Check className="w-4 h-4 text-blue-800 shrink-0" />
                          <span className="tabular-nums">{plan.monthlyCredits.toLocaleString()} AI credits</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="w-4 h-4 text-blue-800 shrink-0" />
                          <span>{plan.exportQuality} exports</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="w-4 h-4 text-blue-800 shrink-0" />
                          <span className="tabular-nums">Up to {plan.maxFileSizeMb} MB uploads</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="w-4 h-4 text-blue-800 shrink-0" />
                          <span>{plan.watermark ? 'Watermarked preview' : 'Clean unwatermarked export'}</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="w-4 h-4 text-blue-800 shrink-0" />
                          <span className="tabular-nums">{plan.teamSeats} {plan.teamSeats === 1 ? 'seat' : 'team seats'}</span>
                        </li>
                      </ul>
                    </div>
                    <button
                      type="button"
                      onClick={onSignIn}
                      className={`mt-6 w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors ${
                        featured
                          ? 'bg-blue-800 hover:bg-blue-900 text-white'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-900'
                      }`}
                    >
                      Get started
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-slate-800">Zacma Technology Group</span>
            <span aria-hidden="true">·</span>
            <span>Empowering Businesses Through Technology</span>
          </div>
          <div>
            <span>video.zacmaa.net</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>Copyright-compliant AI video creation</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
