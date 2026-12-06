/**
 * DEV ONLY: /dev/ui component gallery (A1-T2). Lists every @cat/ui primitive with live examples,
 * the tokens, the canvas surfaces with their ink, and the handwriting fonts. Not part of production
 * builds (see Root.tsx). Sample text is labelled placeholder content.
 */
import '@cat/ui/handwriting-fonts.css';
import {
  Button,
  Checkbox,
  CANVAS_SURFACES,
  cn,
  contrastRatio,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  Field,
  HANDWRITING_STYLES,
  handwritingFontStack,
  handwritingRegistry,
  IconButton,
  Icons,
  INK_SLOTS,
  Input,
  Panel,
  Popover,
  PopoverContent,
  PopoverTrigger,
  resolveInk,
  Select,
  Skeleton,
  Spinner,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TextArea,
  Toolbar,
  ToolbarButton,
  ToolbarSeparator,
  ToolbarToggleGroup,
  ToolbarToggleItem,
  UI_TYPEFACES,
  useToast,
  useTheme,
  type DensityPreference,
  type ThemePreference,
} from '@cat/ui';
import { useState, type ReactNode } from 'react';
type View = 'foundations' | 'components';

export default function UiGallery() {
  const [view, setView] = useState<View>(() =>
    location.hash.includes('components') ? 'components' : 'foundations',
  );
  return (
    <div className="grid h-full grid-rows-[auto_minmax(0,1fr)]">
      <GalleryHeader view={view} setView={setView} />
      <div
        className="min-h-0 overflow-auto"
        // Scrollable and keyboard-reachable even when a view has no focusable content (WCAG 2.1.1).
        tabIndex={0}
        role="region"
        aria-label={view === 'foundations' ? 'Foundations' : 'Components'}
      >
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-8 sm:px-6">
          {view === 'foundations' ? <Foundations /> : <Components />}
        </div>
      </div>
    </div>
  );
}

function GalleryHeader({ view, setView }: { view: View; setView: (v: View) => void }) {
  const { theme, setTheme, density, setDensity, resolvedDensity } = useTheme();
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-surface-sunken px-4 py-2">
      <div className="flex items-center gap-2" role="note" aria-label="About this page">
        <span className="rounded-sm bg-warning-subtle px-2 py-0.5 text-xs font-semibold text-warning">
          Design review environment
        </span>
        <span className="font-heading text-sm font-bold">@cat/ui gallery</span>
        <span className="hidden text-xs text-text-subtle xl:inline">
          Development only · placeholder content · not the product
        </span>
      </div>
      <Seg
        label="View"
        value={view}
        onChange={setView}
        options={[
          ['foundations', 'Foundations'],
          ['components', 'Components'],
        ]}
      />
      <div className="ml-auto flex flex-wrap items-center gap-3">
        <Seg
          label="Appearance"
          value={theme}
          onChange={(v: ThemePreference) => setTheme(v)}
          options={[
            ['light', 'Light'],
            ['dark', 'Dark'],
            ['auto', 'Auto'],
          ]}
        />
        <Seg
          label={`Density (now ${resolvedDensity})`}
          value={density}
          onChange={(v: DensityPreference) => setDensity(v)}
          options={[
            ['auto', 'Auto'],
            ['compact', 'Laptop'],
            ['comfortable', 'Tablet'],
            ['touch', 'Flat panel'],
          ]}
        />
      </div>
    </header>
  );
}

function Seg<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-0.5 rounded-md bg-pressed p-0.5">
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cn(
            'h-control-sm rounded-sm px-2.5 text-xs font-medium',
            value === v ? 'bg-surface text-text shadow-xs' : 'text-text-muted hover:text-text',
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function Block({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-4">
      <div className="grid gap-1">
        <h2 className="text-2xl">{title}</h2>
        {lead && <p className="max-w-3xl text-sm text-text-muted">{lead}</p>}
      </div>
      {children}
    </section>
  );
}
function Card({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'grid content-start gap-3 rounded-lg border border-border bg-surface p-4',
        className,
      )}
    >
      <h3 className="text-xs font-semibold text-text-subtle">{title}</h3>
      {children}
    </div>
  );
}

/* ---------------- Foundations ---------------- */
const COLOR_GROUPS: [string, string[]][] = [
  ['Surfaces', ['bg', 'surface', 'surface-sunken', 'hover', 'pressed']],
  ['Text and lines', ['text', 'text-muted', 'text-subtle', 'border', 'border-strong']],
  ['Brand', ['primary', 'primary-hover', 'primary-subtle', 'accent', 'accent-subtle']],
  ['Semantic', ['success', 'warning', 'danger', 'info']],
];

function Foundations() {
  return (
    <>
      <Block
        title="Colour"
        lead="Light and Dark appearances; Auto follows the system setting. Values come from tokens.css; the contrast of every text and control pair is asserted in CI (tokens.test.ts)."
      >
        <div className="grid gap-4 md:grid-cols-2">
          {COLOR_GROUPS.map(([g, keys]) => (
            <Card key={g} title={g}>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-3">
                {keys.map((k) => (
                  <div key={k} className="grid gap-1">
                    <span
                      className="h-12 rounded-md border border-border"
                      style={{ background: `var(--cat-${k})` }}
                    />
                    <span className="font-mono text-xs">--cat-{k}</span>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      </Block>

      <Block
        title="Canvas surfaces and ink"
        lead="Page content, independent of the app appearance. Default ink is at least 7:1 on its surface; every ink slot resolves to a shade of at least 4.5:1 and is stored as a fixed colour (ADR-017). Asserted in CI (surfaces.test.ts, ink.test.ts)."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          {CANVAS_SURFACES.map((s) => (
            <div key={s.id} data-canvas-surface={s.id} className="grid gap-2">
              <div
                className="grid h-40 content-center justify-items-center gap-3 rounded-lg border border-border bg-canvas text-canvas-ink"
                style={{
                  backgroundImage:
                    'linear-gradient(var(--cat-canvas-pattern) 1px, transparent 1px), linear-gradient(90deg, var(--cat-canvas-pattern) 1px, transparent 1px)',
                  backgroundSize: '24px 24px',
                }}
              >
                <span className="font-heading text-3xl font-bold">3/4 = 6/8</span>
                <ul className="flex flex-wrap justify-center gap-x-2 text-sm font-semibold">
                  {INK_SLOTS.map((slot) => (
                    <li
                      key={slot.id}
                      style={{ color: resolveInk({ kind: 'slot', slot: slot.id }, s.id) }}
                    >
                      {slot.label}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium">{s.label}</span>
                <span className="font-mono text-xs text-text-subtle">
                  {s.background} · ink {contrastRatio(s.defaultInk, s.background).toFixed(1)}:1
                </span>
              </div>
            </div>
          ))}
        </div>
      </Block>

      <Block
        title="Typography"
        lead={`${UI_TYPEFACES.heading.family} for headings, ${UI_TYPEFACES.body.family} for interface and body text (ADR-015). Both are self-hosted. Sizes scale with density: ×1.0625 on tablet, ×1.25 on flat panels.`}
      >
        <Card title="Scale">
          {[
            ['text-4xl', '36', 'font-heading font-bold', 'Good morning, Alex'],
            ['text-3xl', '30', 'font-heading font-bold', 'Your boards'],
            ['text-2xl', '24', 'font-heading font-bold', 'Equivalent fractions'],
            ['text-xl', '20', 'font-heading font-bold', 'Unit 2 · Fractions'],
            ['text-lg', '18', 'font-heading font-semibold', 'Put pages on a board'],
            ['text-base', '16', '', 'Reading text: lesson notes and Copilot replies.'],
            ['text-sm', '14', '', 'Interface default: buttons, menus, panels.'],
            ['text-xs', '12', '', 'Captions, hints, badges and metadata.'],
          ].map(([cls, px, face, sample]) => (
            <div
              key={cls}
              className="grid grid-cols-[90px_40px_minmax(0,1fr)] items-baseline gap-3 border-t border-border pt-2"
            >
              <span className="font-mono text-xs text-text-muted">{cls}</span>
              <span className="font-mono text-xs text-text-subtle">{px}px</span>
              <span className={cn(cls, face, 'truncate')}>{sample}</span>
            </div>
          ))}
        </Card>
      </Block>

      <Block
        title="Board handwriting"
        lead="Opt-in text styles for board content, from the handwriting font registry (ADR-016). The defaults are configuration and can be set per locale or institution."
      >
        <div className="grid gap-4 md:grid-cols-2">
          {HANDWRITING_STYLES.map((style) => {
            const font = handwritingRegistry.resolve(style);
            return (
              <Card key={style} title={style === 'cursive' ? 'Cursive (joined)' : 'Print'}>
                <p className="text-2xl" style={{ fontFamily: handwritingFontStack(font) }}>
                  The quick brown fox jumps over the lazy dog.
                </p>
                <p className="text-xs text-text-subtle">
                  {font.label} · id <span className="font-mono">{font.id}</span> ·{' '}
                  {font.description}
                </p>
              </Card>
            );
          })}
        </div>
      </Block>

      <Block title="Space, radius, elevation, density">
        <div className="grid gap-4 md:grid-cols-3">
          <Card title="Spacing (4 px base, Tailwind default scale)">
            {[1, 2, 3, 4, 6, 8, 12].map((n) => (
              <div key={n} className="flex items-center gap-3 text-xs">
                <span className="w-8 font-mono">{n}</span>
                <span className="h-2.5 rounded-xs bg-primary" style={{ width: n * 8 }} />
                <span className="text-text-subtle">{n * 4}px</span>
              </div>
            ))}
          </Card>
          <Card title="Radius">
            <div className="grid grid-cols-3 gap-3">
              {[
                ['xs', 'chips'],
                ['sm', 'inputs'],
                ['md', 'buttons'],
                ['lg', 'cards'],
                ['xl', 'dialogs'],
              ].map(([r, use]) => (
                <div key={r} className="grid gap-1">
                  <span
                    className="h-10 border border-border-strong bg-surface-sunken"
                    style={{ borderRadius: `var(--cat-radius-${r})` }}
                  />
                  <span className="font-mono text-xs">{r}</span>
                  <span className="text-xs text-text-subtle">{use}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Elevation">
            <div className="grid grid-cols-2 gap-4 py-1">
              {[
                ['xs', 'controls'],
                ['sm', 'cards'],
                ['md', 'floating trays'],
                ['lg', 'dialogs, menus'],
              ].map(([s, use]) => (
                <div key={s} className="grid gap-1.5 text-center">
                  <span
                    className="h-10 rounded-md bg-surface"
                    style={{ boxShadow: `var(--cat-shadow-${s})` }}
                  />
                  <span className="text-xs text-text-subtle">
                    {s} · {use}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
        <Card title="Density">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-text-subtle">
                  <th className="py-1 font-medium">Mode</th>
                  <th className="font-medium">Chosen when</th>
                  <th className="font-medium">Control</th>
                  <th className="font-medium">Tool</th>
                  <th className="font-medium">Type</th>
                  <th className="font-medium">Sidebar</th>
                </tr>
              </thead>
              <tbody className="[&_td]:py-1.5 [&_tr]:border-t [&_tr]:border-border">
                <tr>
                  <td className="font-medium">Laptop</td>
                  <td>fine pointer</td>
                  <td>36</td>
                  <td>40</td>
                  <td>×1</td>
                  <td>360</td>
                </tr>
                <tr>
                  <td className="font-medium">Tablet</td>
                  <td>touch</td>
                  <td>44</td>
                  <td>48</td>
                  <td>×1.0625</td>
                  <td>380</td>
                </tr>
                <tr>
                  <td className="font-medium">Flat panel</td>
                  <td>touch and ≥ 1600 px</td>
                  <td>56</td>
                  <td>60</td>
                  <td>×1.25</td>
                  <td>440</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
      </Block>
    </>
  );
}

/* ---------------- Components ---------------- */
function Components() {
  const [dialog, setDialog] = useState(false);
  const [sw, setSw] = useState(true);
  const [tool, setTool] = useState('pen');
  const [title, setTitle] = useState('');
  const [surface, setSurface] = useState('paper');
  const [pages, setPages] = useState({ numbers: true, notes: false });
  const toast = useToast();
  return (
    <Block
      title="Components"
      lead="Every primitive is keyboard-operable with a visible focus ring. Feature packages compose these and never import Radix directly."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Button">
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={<Icons.Plus />}>
              New board
            </Button>
            <Button>Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger" icon={<Icons.Trash2 />}>
              Delete
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm">Small</Button>
            <Button size="lg" variant="primary">
              Large
            </Button>
            <Button loading variant="primary">
              Saving
            </Button>
            <Button disabled>Disabled</Button>
          </div>
        </Card>
        <Card title="IconButton and Toolbar (arrow keys move focus)">
          <div className="flex flex-wrap items-center gap-1">
            <IconButton label="Undo" shortcut="Ctrl Z" icon={<Icons.Undo2 />} />
            <IconButton label="Pen" pressed icon={<Icons.PenLine />} />
            <IconButton label="Redo" disabled icon={<Icons.Redo2 />} />
          </div>
          <Toolbar
            aria-label="Example tools"
            className="w-fit rounded-lg border border-border bg-surface p-1 shadow-md"
          >
            <ToolbarToggleGroup label="Tool" value={tool} onValueChange={setTool}>
              <ToolbarToggleItem value="select" label="Select" icon={<Icons.MousePointer2 />} />
              <ToolbarToggleItem value="pen" label="Pen" icon={<Icons.PenLine />} />
              <ToolbarToggleItem value="eraser" label="Eraser" icon={<Icons.Eraser />} />
            </ToolbarToggleGroup>
            <ToolbarSeparator />
            <ToolbarButton label="Insert image" icon={<Icons.ImagePlus />} size="tool" />
          </Toolbar>
        </Card>
        <Card title="Field, Input, TextArea">
          <Field
            label="Board title"
            required
            hint="Up to 200 characters."
            {...(title.length > 200 ? { error: 'Use 200 characters or fewer.' } : {})}
          >
            {(p) => (
              <Input
                {...p}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="For example: Photosynthesis recap"
              />
            )}
          </Field>
          <Field label="Pages" error="Pages must be between 1 and 4.">
            {(p) => <Input {...p} defaultValue="7-2" className="font-mono" />}
          </Field>
          <Field label="Teacher notes">
            {(p) => <TextArea {...p} placeholder="What to emphasise in this lesson" />}
          </Field>
        </Card>
        <Card title="Switch, Tabs">
          <div className="flex items-center gap-3">
            <Switch id="g-switch" checked={sw} onCheckedChange={setSw} />
            <label htmlFor="g-switch" className="text-sm">
              Draw with stylus only
            </label>
          </div>
          <Tabs defaultValue="properties">
            <TabsList aria-label="Example tabs">
              <TabsTrigger value="properties">
                <Icons.SlidersHorizontal />
                Properties
              </TabsTrigger>
              <TabsTrigger value="tools">
                <Icons.Wrench />
                Tools
              </TabsTrigger>
              <TabsTrigger value="copilot">
                <Icons.Sparkles />
                Copilot
              </TabsTrigger>
            </TabsList>
            <TabsContent value="properties" className="pt-3 text-sm text-text-muted">
              Contextual properties of the selection or active tool.
            </TabsContent>
            <TabsContent value="tools" className="pt-3 text-sm text-text-muted">
              Teaching tools catalogue.
            </TabsContent>
            <TabsContent value="copilot" className="pt-3 text-sm text-text-muted">
              AI Teaching Copilot.
            </TabsContent>
          </Tabs>
        </Card>
        <Card title="Dialog and DropdownMenu">
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" icon={<Icons.Trash2 />} onClick={() => setDialog(true)}>
              Delete board…
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button icon={<Icons.ChevronDown />}>Board actions</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel>Board</DropdownMenuLabel>
                <DropdownMenuItem>
                  <Icons.ArrowRight />
                  Open
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <Icons.BookOpen />
                  Link to lesson
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem tone="danger">
                  <Icons.Trash2 />
                  Delete…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <Dialog
            open={dialog}
            onOpenChange={setDialog}
            title="Delete “Equivalent fractions”?"
            description="The board and its 3 pages are removed. Linked lessons stay."
            footer={
              <>
                <Button onClick={() => setDialog(false)}>Keep board</Button>
                <Button variant="danger" onClick={() => setDialog(false)}>
                  Delete board
                </Button>
              </>
            }
          />
        </Card>
        <Card title="Select and Checkbox">
          <Field label="Page background" hint="Opens with Enter, Space or a tap; type to jump.">
            {(p) => (
              <Select
                {...p}
                value={surface}
                onValueChange={setSurface}
                options={CANVAS_SURFACES.map((s) => ({ value: s.id, label: s.label }))}
              />
            )}
          </Field>
          <div className="grid">
            <Checkbox
              checked={
                pages.numbers && pages.notes
                  ? true
                  : pages.numbers || pages.notes
                    ? 'indeterminate'
                    : false
              }
              onCheckedChange={(v) => setPages({ numbers: v, notes: v })}
              label="Export everything"
            />
            <div className="grid pl-6">
              <Checkbox
                checked={pages.numbers}
                onCheckedChange={(v) => setPages({ ...pages, numbers: v })}
                label="Page numbers"
              />
              <Checkbox
                checked={pages.notes}
                onCheckedChange={(v) => setPages({ ...pages, notes: v })}
                label="Teacher notes"
                description="Printed on a separate page."
              />
            </div>
          </div>
        </Card>
        <Card title="Popover and Toast">
          <div className="flex flex-wrap gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button icon={<Icons.Layers />}>Pages</Button>
              </PopoverTrigger>
              <PopoverContent aria-label="Pages" className="w-72">
                <p className="mb-2 font-semibold">Pages</p>
                <ol className="grid gap-1 text-sm text-text-muted">
                  <li>1. Warm-up</li>
                  <li>2. Practice</li>
                  <li>3. Exit ticket</li>
                </ol>
              </PopoverContent>
            </Popover>
            <Button
              onClick={() =>
                toast({
                  title: 'Board deleted',
                  description: 'Equivalent fractions',
                  action: {
                    label: 'Undo',
                    onClick: () => toast({ title: 'Board restored', tone: 'success' }),
                  },
                })
              }
            >
              Show toast
            </Button>
            <Button
              onClick={() =>
                toast({
                  title: 'Upload failed',
                  description: 'The file is larger than 50 MB.',
                  tone: 'danger',
                })
              }
            >
              Error toast
            </Button>
          </div>
          <p className="text-xs text-text-subtle">
            Toasts can be swiped down to dismiss; F8 moves focus to them.
          </p>
        </Card>
        <Card title="Loading">
          <div className="flex items-center gap-4">
            <Spinner size="sm" />
            <Spinner />
            <Spinner size="lg" />
          </div>
          <div className="grid gap-2" aria-hidden="true">
            <Skeleton className="h-24 rounded-lg" />
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </Card>
        <Card title="Panel (sidebar tab frame)" className="md:col-span-2">
          <div className="h-56 overflow-hidden rounded-lg border border-border">
            <Panel
              title="Lesson"
              subtitle="Equivalent fractions · 45 min"
              icon={<Icons.BookOpen />}
              actions={<IconButton label="Collapse" icon={<Icons.PanelRightClose />} />}
            >
              <ul className="grid gap-2 p-4 text-sm">
                {[
                  'Recognise equivalent fractions',
                  'Generate them by multiplying',
                  'Simplify to lowest terms',
                ].map((o) => (
                  <li key={o} className="flex gap-2">
                    <Icons.Check className="size-4 text-success" />
                    {o}
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </Card>
        <Card title="EmptyState: nothing yet vs unavailable" className="md:col-span-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-border">
              <EmptyState
                icon={<Icons.LayoutGrid />}
                title="No boards yet"
                description="Create a board for your next lesson."
                action={
                  <Button variant="primary" size="sm" icon={<Icons.Plus />}>
                    New board
                  </Button>
                }
              />
            </div>
            <div className="rounded-lg border border-border">
              <EmptyState
                tone="unavailable"
                icon={<Icons.PlugZap />}
                title="AI assistant is not configured on this server"
                description="An administrator needs to connect a provider."
              />
            </div>
          </div>
        </Card>
      </div>
    </Block>
  );
}
