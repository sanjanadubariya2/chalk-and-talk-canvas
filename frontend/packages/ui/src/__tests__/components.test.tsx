import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Pen, Trash2 } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../components/Button';
import { Dialog } from '../components/Dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../components/DropdownMenu';
import { Field, Input } from '../components/Field';
import { IconButton } from '../components/IconButton';
import { Switch } from '../components/Switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/Tabs';
import { Toolbar, ToolbarToggleGroup, ToolbarToggleItem } from '../components/Toolbar';
import { TooltipProvider } from '../components/Tooltip';

const wrap = (ui: ReactNode) => render(<TooltipProvider delayDuration={0}>{ui}</TooltipProvider>);

describe('Button', () => {
  it('is a keyboard-activated button', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    const btn = screen.getByRole('button', { name: 'Save' });
    btn.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(2);
    expect(btn).toHaveAttribute('type', 'button');
  });

  it('blocks clicks and announces busy while loading', async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Save
      </Button>,
    );
    const btn = screen.getByRole('button', { name: 'Save' });
    expect(btn).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('does not fire when disabled', async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Save
      </Button>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('IconButton', () => {
  it('has an accessible name, toggle state and a tooltip on keyboard focus', async () => {
    wrap(<IconButton label="Pen" icon={<Pen />} pressed shortcut="P" />);
    const btn = screen.getByRole('button', { name: 'Pen' });
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    await userEvent.tab();
    expect(btn).toHaveFocus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Pen');
  });
});

describe('Field', () => {
  it('links label, hint and error to the control', () => {
    render(
      <Field label="Board title" hint="Up to 200 characters." error="Give the board a title.">
        {(p) => <Input {...p} />}
      </Field>,
    );
    const input = screen.getByRole('textbox', { name: 'Board title' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Up to 200 characters. Give the board a title.');
  });

  it('is valid without an error', () => {
    render(<Field label="Title">{(p) => <Input {...p} />}</Field>);
    expect(screen.getByRole('textbox', { name: 'Title' })).not.toHaveAttribute('aria-invalid');
  });
});

describe('Switch', () => {
  it('toggles with Space and exposes role=switch', async () => {
    function Harness() {
      const [on, setOn] = useState(false);
      return <Switch aria-label="Draw with stylus only" checked={on} onCheckedChange={setOn} />;
    }
    render(<Harness />);
    const sw = screen.getByRole('switch', { name: 'Draw with stylus only' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    sw.focus();
    await userEvent.keyboard(' ');
    expect(sw).toHaveAttribute('aria-checked', 'true');
  });
});

describe('Tabs', () => {
  it('moves between tabs with arrow keys', async () => {
    render(
      <Tabs defaultValue="props">
        <TabsList aria-label="Sidebar">
          <TabsTrigger value="props">Properties</TabsTrigger>
          <TabsTrigger value="tools">Tools</TabsTrigger>
          <TabsTrigger value="copilot">Copilot</TabsTrigger>
        </TabsList>
        <TabsContent value="props">Props body</TabsContent>
        <TabsContent value="tools">Tools body</TabsContent>
        <TabsContent value="copilot">Copilot body</TabsContent>
      </Tabs>,
    );
    screen.getByRole('tab', { name: 'Properties' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Tools' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Tools' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Tools body');
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Copilot' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('Toolbar', () => {
  it('uses roving focus and single selection', async () => {
    function Harness() {
      const [tool, setTool] = useState('pen');
      return (
        <Toolbar aria-label="Drawing tools" orientation="vertical">
          <ToolbarToggleGroup
            label="Tool"
            orientation="vertical"
            value={tool}
            onValueChange={setTool}
          >
            <ToolbarToggleItem value="pen" label="Pen" icon={<Pen />} />
            <ToolbarToggleItem value="eraser" label="Eraser" icon={<Trash2 />} />
          </ToolbarToggleGroup>
        </Toolbar>
      );
    }
    wrap(<Harness />);
    expect(screen.getByRole('toolbar', { name: 'Drawing tools' })).toHaveAttribute(
      'aria-orientation',
      'vertical',
    );
    const pen = screen.getByRole('radio', { name: 'Pen' });
    const eraser = screen.getByRole('radio', { name: 'Eraser' });
    await userEvent.tab();
    expect(pen).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(eraser).toHaveFocus();
    await userEvent.keyboard(' ');
    expect(eraser).toHaveAttribute('aria-checked', 'true');
    expect(pen).toHaveAttribute('aria-checked', 'false');
    // Pressing the active tool again keeps it selected (a tool is always active).
    await userEvent.keyboard(' ');
    expect(eraser).toHaveAttribute('aria-checked', 'true');
  });
});

describe('Dialog', () => {
  it('opens named, traps focus, closes on Escape and returns focus', async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button onClick={() => setOpen(true)}>Delete board</Button>
          <Dialog
            open={open}
            onOpenChange={setOpen}
            title="Delete this board?"
            description="All pages are removed."
            footer={<Button variant="danger">Delete</Button>}
          />
        </>
      );
    }
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Delete board' });
    await userEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Delete this board?' });
    expect(dialog).toHaveAccessibleDescription('All pages are removed.');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('focuses initialFocusRef when it opens and still returns focus to the trigger', async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      const input = useRef<HTMLInputElement>(null);
      return (
        <>
          <Button onClick={() => setOpen(true)}>Find</Button>
          <Dialog open={open} onOpenChange={setOpen} title="Find" initialFocusRef={input}>
            <Input ref={input} aria-label="Search" />
          </Dialog>
        </>
      );
    }
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Find' });
    await userEvent.click(trigger);
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Search' })).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});

describe('DropdownMenu', () => {
  it('opens from the keyboard and activates items with Enter', async () => {
    const onRename = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button>Board actions</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={onRename}>Rename</DropdownMenuItem>
          <DropdownMenuItem tone="danger">Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    screen.getByRole('button', { name: 'Board actions' }).focus();
    await userEvent.keyboard('{Enter}');
    const menu = await screen.findByRole('menu');
    expect(menu).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    expect(onRename).toHaveBeenCalledTimes(1);
  });

  it('is non-modal: the page is not aria-hidden while open, and Escape returns focus', async () => {
    render(
      <div>
        <button type="button">Elsewhere</button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button>Board actions</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>Rename</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>,
    );
    const trigger = screen.getByRole('button', { name: 'Board actions' });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('menu');
    expect(document.querySelector('[aria-hidden="true"] button')).toBeNull();
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
