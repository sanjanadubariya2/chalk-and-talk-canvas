/**
 * Shell composition (apps/web in production). Feature modules are composed here only:
 * they never import each other (module-boundaries §2).
 */
import { useEffect, useRef, useState } from 'react';
import { lastBoard } from './modules/shell/device-store';
import './modules/teaching-tools';   // registers teaching-tools/function-graph renderer
import './modules/curriculum';       // registers curriculum/pdf-page renderer
import { LibraryScreen, ReaderScreen, pdfPageElements } from './modules/curriculum';
import { uid } from './modules/canvas-engine/model';
import { AppShell } from './modules/shell/AppShell';
import { DesignReview } from './modules/shell/DesignReview';
import { SettingsPage } from './modules/shell/SettingsPage';
import { ToolboxPage } from './modules/shell/ToolboxPage';
import { Home, NewBoardDialog } from './modules/shell/Home';
import { NavProvider, useRoute, useStore } from './modules/shell/store';
import { lastPageByBoard, Workspace } from './modules/shell/Workspace';
import { useToast } from './modules/ui';
import type { Lesson } from './prototype-data';

export function App() {
  const [route, go] = useRoute();
  const { boards, updateBoard } = useStore();
  const toast = useToast();
  const [lessonForNew, setLessonForNew] = useState<Lesson | null>(null);

  let content;
  if (route.name === 'start') {
    content = <StartCanvas />;
  } else if (route.name === 'board') {
    content = <Workspace key={route.id} boardId={route.id} />;
  } else if (route.name === 'reader') {
    content = (
      <ReaderScreen resourceId={route.resourceId} boards={boards} targetBoardId={route.boardId}
        onBack={() => (route.boardId ? go({ name: 'board', id: route.boardId }) : history.back())}
        onInsert={(boardId, pages, mode) => {
          updateBoard(boardId, (b) => {
            if (mode === 'new-pages') {
              const added = pages.map((n) => ({ id: uid('p'), title: `Worksheet p.${n}`, pattern: 'none' as const, surface: 'paper' as const, elements: pdfPageElements(route.resourceId, [n]) }));
              lastPageByBoard.set(boardId, b.pages.length);
              return { ...b, pages: [...b.pages, ...added] };
            }
            const idx = Math.min(lastPageByBoard.get(boardId) ?? 0, b.pages.length - 1);
            return { ...b, pages: b.pages.map((p, i) => (i === idx ? { ...p, elements: [...p.elements, ...pdfPageElements(route.resourceId, pages, 120, 700)] } : p)) };
          });
          go({ name: 'board', id: boardId });
          toast(`Inserted ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`, 'success');
        }} />
    );
  } else {
    content = (
      <AppShell route={route}>
        {route.name === 'home' && <Home />}
        {route.name === 'library' && (
          <LibraryScreen lessonId={route.lessonId} tab={route.tab} onTab={(t) => go({ name: 'library', tab: t })}
            onOpenLesson={(id) => go({ name: 'library', lessonId: id })} onOpenBoard={(id) => go({ name: 'board', id })}
            onCreateBoardForLesson={setLessonForNew} onOpenReader={(rid) => go({ name: 'reader', resourceId: rid })} />
        )}
        {route.name === 'review' && <DesignReview section={route.section} />}
        {route.name === 'toolbox' && <ToolboxPage category={route.category} />}
        {route.name === 'settings' && <SettingsPage />}
        {lessonForNew && <NewBoardDialog key={lessonForNew.id} open onOpenChange={(o) => !o && setLessonForNew(null)} preset={{ lessonId: lessonForNew.id, title: lessonForNew.title }} />}
      </AppShell>
    );
  }
  return <NavProvider value={go}>{content}</NavProvider>;
}

/**
 * First access opens a canvas, not the boards dashboard: the board used last on this device, or a new
 * blank board. The dashboard stays one tap away (the back arrow on the board).
 */
function StartCanvas() {
  const { boards, ready, createBoard } = useStore();
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    const last = lastBoard.get();
    const id = boards.some((b) => b.id === last) ? last! : createBoard({ title: 'Untitled board', pattern: 'dots', surface: 'paper' }).id;
    location.replace(`#board-${id}`);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="h-full grid place-items-center text-sm text-ink-3" role="status">Opening your board…</div>;
}
