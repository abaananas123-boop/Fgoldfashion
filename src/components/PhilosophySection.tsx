import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  PhilosophyPillar,
  ProofMetric,
  SectionAlign,
  SiteConfig,
  SiteVisibilityConfig,
} from '../types';
import { InlineEditControls, RestoreHiddenPill } from './InlineEditControls';
import { QuickSingleFieldSpec } from './Header';
import { ResilientImage } from './ResilientImage';

interface PhilosophySectionProps {
  storeName: string;
  philosophy: SiteConfig['philosophy'];
  visibility?: SiteVisibilityConfig;
  isHomeEditMode?: boolean;
  alignment?: SectionAlign;
  reverseSplit?: boolean;
  onEditHeader?: () => void;
  onHideSection?: () => void;
  onAddPillar?: () => void;
  onEditPillar?: (index: number, pillar: PhilosophyPillar) => void;
  onDeletePillar?: (index: number) => void;
  onAddMetric?: () => void;
  onEditMetric?: (index: number, metric: ProofMetric) => void;
  onDeleteMetric?: (index: number) => void;
  onToggleVisibility?: (key: keyof SiteVisibilityConfig) => void;
  onQuickEditField?: (spec: QuickSingleFieldSpec) => void;
}

export function PhilosophySection({
  storeName,
  philosophy,
  visibility,
  isHomeEditMode = false,
  alignment = 'left',
  reverseSplit = false,
  onEditHeader,
  onHideSection,
  onAddPillar,
  onEditPillar,
  onDeletePillar,
  onAddMetric,
  onEditMetric,
  onDeleteMetric,
  onToggleVisibility,
  onQuickEditField,
}: PhilosophySectionProps) {
  if (!philosophy.visible) return null;

  const showHeading = visibility?.showPhilosophyHeading ?? true;
  const showImage = visibility?.showPhilosophyImage ?? true;
  const showPillars = visibility?.showPhilosophyPillars ?? true;
  const showMetrics = visibility?.showPhilosophyMetrics ?? true;

  const textAlignClass =
    alignment === 'center'
      ? 'text-center'
      : alignment === 'right'
        ? 'text-right'
        : 'text-left';

  return (
    <section
      id="philosophy"
      className="philosophy-aurora-band backdrop-blur-sm py-16 lg:py-20"
    >
      <div className="max-w-6xl mx-auto px-6">
        {isHomeEditMode && (
          <div className="flex flex-wrap items-center justify-between gap-3 pb-6 mb-6 border-b border-slate-900/10">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-600">
              Atelier &amp; Story Section
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {!showImage && onToggleVisibility && (
                <RestoreHiddenPill
                  label="Story Photo"
                  onRestore={() => onToggleVisibility('showPhilosophyImage')}
                />
              )}
              {!showPillars && onToggleVisibility && (
                <RestoreHiddenPill
                  label="Value Pillars"
                  onRestore={() => onToggleVisibility('showPhilosophyPillars')}
                />
              )}
              {!showMetrics && onToggleVisibility && (
                <RestoreHiddenPill
                  label="Metrics"
                  onRestore={() => onToggleVisibility('showPhilosophyMetrics')}
                />
              )}
              {onEditHeader && (
                <button
                  type="button"
                  onClick={onEditHeader}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#141413] bg-white border border-[#D4D4CE] rounded-full hover:border-[#141413] cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Heading &amp; Photo</span>
                </button>
              )}
              {onAddPillar && (
                <button
                  type="button"
                  onClick={onAddPillar}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#141413] bg-white border border-[#D4D4CE] rounded-full hover:border-[#141413] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Pillar</span>
                </button>
              )}
              {onAddMetric && (
                <button
                  type="button"
                  onClick={onAddMetric}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#141413] bg-white border border-[#D4D4CE] rounded-full hover:border-[#141413] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Metric</span>
                </button>
              )}
              {onHideSection && (
                <button
                  type="button"
                  onClick={onHideSection}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[var(--accent)] bg-white border border-[#D4D4CE] rounded-full hover:border-[var(--accent)] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hide Story Section</span>
                </button>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          {/* Editorial Lab Photography */}
          {showImage && (
            <div className={`lg:col-span-6 ${reverseSplit ? 'lg:order-2' : 'lg:order-1'} relative`}>
              {isHomeEditMode && onToggleVisibility && (
                <div className="absolute top-3 right-3 z-10">
                  <InlineEditControls
                    label="Story Image"
                    onEdit={onEditHeader}
                    onHide={() => onToggleVisibility('showPhilosophyImage')}
                  />
                </div>
              )}
              <div className="glass-surface h-full min-h-[300px] lg:min-h-[420px] rounded-2xl overflow-hidden p-1.5">
                <div className="w-full h-full rounded-xl overflow-hidden bg-[#F4F6FA]">
                  <ResilientImage
                    src={philosophy.imageUrl}
                    alt={`${storeName} formulation studio`}
                    fallbackLabel={`${storeName} Botanical Formulation Studio`}
                    enableFullPreview
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Numbered Formulation Principles & Adjacent Quantitative Rigor */}
          <div
            className={`${
              showImage ? 'lg:col-span-6' : 'lg:col-span-12 max-w-3xl mx-auto w-full'
            } ${reverseSplit ? 'lg:order-1' : 'lg:order-2'} flex flex-col justify-center ${textAlignClass}`}
          >
            {showHeading ? (
              <div className="mb-6">
                <div className="flex items-center gap-2 mb-3">
                  <p className="text-xs font-medium tracking-widest uppercase text-[var(--accent)]">
                    {philosophy.eyebrow}
                  </p>
                  {isHomeEditMode && (
                    <InlineEditControls
                      label="Story Eyebrow"
                      onEdit={
                        onQuickEditField
                          ? () =>
                              onQuickEditField({
                                fieldId: 'philosophyEyebrow',
                                title: 'Story Section Eyebrow',
                                label: 'Eyebrow Text',
                                value: philosophy.eyebrow,
                              })
                          : onEditHeader
                      }
                    />
                  )}
                </div>
                <div className="flex items-start gap-2">
                  <h2 className="font-serif text-3xl sm:text-4xl font-medium text-[#141413] leading-tight text-balance flex-1">
                    {philosophy.heading}
                  </h2>
                  {isHomeEditMode && (
                    <InlineEditControls
                      label="Story Heading"
                      className="mt-1"
                      onEdit={
                        onQuickEditField
                          ? () =>
                              onQuickEditField({
                                fieldId: 'philosophyHeading',
                                title: 'Story Section Heading',
                                label: 'Heading Text',
                                value: philosophy.heading,
                                multiline: true,
                                visibilityKey: 'showPhilosophyHeading',
                                isVisible: showHeading,
                              })
                          : onEditHeader
                      }
                      onHide={
                        onToggleVisibility
                          ? () => onToggleVisibility('showPhilosophyHeading')
                          : undefined
                      }
                    />
                  )}
                </div>
              </div>
            ) : (
              isHomeEditMode &&
              onToggleVisibility && (
                <div className="mb-5">
                  <RestoreHiddenPill
                    label="Story Heading"
                    onRestore={() => onToggleVisibility('showPhilosophyHeading')}
                  />
                </div>
              )
            )}

            {showPillars && (
              <div className="relative">
                {isHomeEditMode && onToggleVisibility && (
                  <div className="flex items-center justify-between gap-2 pb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Value Pillars
                    </span>
                    <InlineEditControls
                      label="Value Pillars List"
                      onHide={() => onToggleVisibility('showPhilosophyPillars')}
                    />
                  </div>
                )}
                <div className="divide-y divide-slate-900/10 border-t border-b border-slate-900/10">
                  {philosophy.pillars.map((pillar, idx) => (
                    <div
                      key={idx}
                      className="py-4 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-semibold text-[#141413]">
                          {pillar.title}
                        </h3>
                        <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                          {pillar.description}
                        </p>
                      </div>

                      {isHomeEditMode && (
                        <div className="flex items-center gap-1 shrink-0">
                          {onEditPillar && (
                            <button
                              type="button"
                              onClick={() => onEditPillar(idx, pillar)}
                              aria-label={`Edit ${pillar.title}`}
                              className="p-1 text-slate-600 hover:text-[#141413] cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onDeletePillar && (
                            <button
                              type="button"
                              onClick={() => onDeletePillar(idx)}
                              aria-label={`Delete ${pillar.title}`}
                              className="p-1 text-slate-600 hover:text-[var(--accent)] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Adjacent Proof Strip */}
            {showMetrics && (
              <div className="pt-6">
                {isHomeEditMode && onToggleVisibility && (
                  <div className="flex items-center justify-between gap-2 pb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Proof Metrics
                    </span>
                    <InlineEditControls
                      label="Proof Metrics"
                      onHide={() => onToggleVisibility('showPhilosophyMetrics')}
                    />
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-6">
                  {philosophy.metrics.map((metric, idx) => (
                    <div
                      key={idx}
                      className="glass-surface p-3.5 rounded-xl flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-serif text-2xl font-semibold text-[var(--accent)] tabular-nums">
                          {metric.value}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">{metric.label}</p>
                      </div>

                      {isHomeEditMode && (
                        <div className="flex items-center gap-1 shrink-0">
                          {onEditMetric && (
                            <button
                              type="button"
                              onClick={() => onEditMetric(idx, metric)}
                              aria-label={`Edit ${metric.label}`}
                              className="p-1 text-slate-600 hover:text-[#141413] cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                          {onDeleteMetric && (
                            <button
                              type="button"
                              onClick={() => onDeleteMetric(idx)}
                              aria-label={`Delete ${metric.label}`}
                              className="p-1 text-slate-600 hover:text-[var(--accent)] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
