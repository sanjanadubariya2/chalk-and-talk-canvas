import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '../components/Button';
import { Checkbox } from '../components/Checkbox';
import { Dialog } from '../components/Dialog';
import { Field, Input } from '../components/Field';
import { IconButton } from '../components/IconButton';
import { Switch } from '../components/Switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/Tabs';
import { Toolbar, ToolbarToggleGroup, ToolbarToggleItem } from '../components/Toolbar';
import { TooltipProvider } from '../components/Tooltip';
import { axeViolations } from '../testing';

describe('axeViolations (the workspace axe helper, CR-A4-1)', () => {
  it('passes the primitives composed as a feature package would', async () => {
    render(
      <TooltipProvider>
        <main>
          <Button variant="primary">New board</Button>
          <IconButton label="Undo" icon={<svg aria-hidden="true" />} />
          <Field label="Board title" hint="Up to 200 characters.">
            {(p) => <Input {...p} />}
          </Field>
          <Switch aria-label="Draw with stylus only" checked onCheckedChange={() => undefined} />
          <Checkbox checked={false} onCheckedChange={() => undefined} label="Page numbers" />
          <Tabs defaultValue="a">
            <TabsList aria-label="Sidebar">
              <TabsTrigger value="a">Properties</TabsTrigger>
              <TabsTrigger value="b">Copilot</TabsTrigger>
            </TabsList>
            <TabsContent value="a">Selection properties</TabsContent>
            <TabsContent value="b">Assistant</TabsContent>
          </Tabs>
          <Toolbar aria-label="Tools">
            <ToolbarToggleGroup label="Tool" value="pen" onValueChange={() => undefined}>
              <ToolbarToggleItem value="pen" label="Pen" icon={<svg aria-hidden="true" />} />
              <ToolbarToggleItem value="eraser" label="Eraser" icon={<svg aria-hidden="true" />} />
            </ToolbarToggleGroup>
          </Toolbar>
          <Dialog
            open
            onOpenChange={() => undefined}
            title="Delete board?"
            description="Pages go too."
          />
        </main>
      </TooltipProvider>,
    );
    // The dialog renders in a portal, so scan the whole body.
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it('reports real violations with readable output', async () => {
    const { container } = render(
      <div>
        <button type="button" />
        <img src="board.png" />
      </div>,
    );
    const rules = (await axeViolations(container)).map((v) => v.rule).sort();
    expect(rules).toEqual(['button-name', 'image-alt']);
  });
});
