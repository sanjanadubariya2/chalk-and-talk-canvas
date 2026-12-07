import { DiceWidget } from '../classroom/DiceWidget';
import { NamePickerWidget } from '../classroom/NamePickerWidget';
import { TeamPointsWidget } from '../classroom/TeamPointsWidget';
import { DocumentCameraWidget } from '../media/DocumentCameraWidget';
import { ScreenRecorderWidget } from '../media/ScreenRecorderWidget';
import { PendulumWidget } from '../simulations/PendulumWidget';
import { ProjectileWidget } from '../simulations/ProjectileWidget';
import { CalculatorWidget } from './CalculatorWidget';
import { ScientificCalculatorWidget } from './ScientificCalculatorWidget';
import { StopwatchWidget } from './StopwatchWidget';
import { TimerWidget } from './TimerWidget';

/** Zero-prop, unframed forms of the widgets, for a host with its own title bar (A1-T6 windows). */
export const CalculatorContent = () => <CalculatorWidget framed={false} />;
export const ScientificCalculatorContent = () => <ScientificCalculatorWidget framed={false} />;
export const TimerContent = () => <TimerWidget framed={false} />;
export const StopwatchContent = () => <StopwatchWidget framed={false} />;
export const PendulumContent = () => <PendulumWidget framed={false} />;
export const ProjectileContent = () => <ProjectileWidget framed={false} />;
export const DiceContent = () => <DiceWidget framed={false} />;
export const NamePickerContent = () => <NamePickerWidget framed={false} />;
export const TeamPointsContent = () => <TeamPointsWidget framed={false} />;
export const ScreenRecorderContent = () => <ScreenRecorderWidget framed={false} />;
export const DocumentCameraContent = () => <DocumentCameraWidget framed={false} />;
