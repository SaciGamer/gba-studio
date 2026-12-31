import { forwardRef, type CSSProperties, type HTMLAttributes } from 'react';
import {
  AlignCenter, AlignCenterHorizontal, AlignEndHorizontal, AlignLeft, AlignRight, AlignStartHorizontal, ArrowDown, ArrowLeft,
  ArrowLeftRight, ArrowRight, ArrowUp, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight,
  CircleAlert, CircleCheck, CirclePlay, CircleX, CloudDownload, Copy, Crosshair, Download,
  Eye, EyeOff, FilePlus, FileText, Files, Folder, FolderOpen, GitBranch,
  Grid2X2, GripVertical, Headphones, House, Image, Inbox, Link, LoaderCircle,
  MapPin, Maximize2, Mic, Minimize2, PaintBucket, PanelsTopLeft, Pause,
  Pencil, Plus, Redo2, RotateCw, Save, Scan, Scissors, Search,
  Settings, SkipBack, SkipForward, Square, SquarePlay, SquarePlus, Star, Table,
  Tag, Trash2, Triangle, TriangleAlert, Undo2, Unplug, Upload, UserRound,
  UsersRound, Volume2, VolumeX, Wrench, X, Zap, ZoomIn, ZoomOut, type LucideIcon,
} from 'lucide-react';

// Keep the span contract used by Ant Design controls, event headers and hit targets.
interface EditorIconProps extends HTMLAttributes<HTMLSpanElement> {
  rotate?: number;
  spin?: boolean;
  twoToneColor?: readonly [string, string];
}

interface IconOptions {
  fill?: boolean;
  rotate?: number;
  spin?: boolean;
}

function editorIcon(Glyph: LucideIcon, name: string, options: IconOptions = {}) {
  const Icon = forwardRef<HTMLSpanElement, EditorIconProps>(({
    className, style, rotate = 0, spin = options.spin, twoToneColor, ...props
  }, ref) => {
    const rotation = rotate + (options.rotate ?? 0);
    const colorStyle: CSSProperties = twoToneColor ? { color: twoToneColor[0] } : {};
    return <span ref={ref} role="img" aria-label={name} tabIndex={props.onClick ? -1 : undefined} {...props}
      className={['anticon', 'anticon-' + name, className].filter(Boolean).join(' ')}
      style={{ display: 'inline-flex', alignItems: 'center', lineHeight: 0, verticalAlign: '-0.125em', ...colorStyle, ...style }}>
      <Glyph size="1em" aria-hidden="true" data-icon={name}
        className={spin ? 'gba-icon-spin' : undefined}
        fill={twoToneColor?.[1] ?? (options.fill ? 'currentColor' : 'none')}
        style={rotation ? { transform: 'rotate(' + rotation + 'deg)' } : undefined} />
    </span>;
  });
  Icon.displayName = Glyph.displayName;
  return Icon;
}

export const AimOutlined = /* @__PURE__ */ editorIcon(Crosshair, 'aim');
export const AlignCenterOutlined = /* @__PURE__ */ editorIcon(AlignCenter, 'align-center');
export const AlignLeftOutlined = /* @__PURE__ */ editorIcon(AlignLeft, 'align-left');
export const AlignRightOutlined = /* @__PURE__ */ editorIcon(AlignRight, 'align-right');
export const ArrowDownOutlined = /* @__PURE__ */ editorIcon(ArrowDown, 'arrow-down');
export const ArrowLeftOutlined = /* @__PURE__ */ editorIcon(ArrowLeft, 'arrow-left');
export const ArrowRightOutlined = /* @__PURE__ */ editorIcon(ArrowRight, 'arrow-right');
export const ArrowUpOutlined = /* @__PURE__ */ editorIcon(ArrowUp, 'arrow-up');
export const AudioMutedOutlined = /* @__PURE__ */ editorIcon(VolumeX, 'audio-muted');
export const AudioOutlined = /* @__PURE__ */ editorIcon(Mic, 'audio');
export const BgColorsOutlined = /* @__PURE__ */ editorIcon(PaintBucket, 'bg-colors');
export const BookOutlined = /* @__PURE__ */ editorIcon(BookOpen, 'book');
export const BorderInnerOutlined = /* @__PURE__ */ editorIcon(Grid2X2, 'border-inner');
export const BorderOutlined = /* @__PURE__ */ editorIcon(Square, 'border');
export const BorderlessTableOutlined = /* @__PURE__ */ editorIcon(Grid2X2, 'borderless-table');
export const BranchesOutlined = /* @__PURE__ */ editorIcon(GitBranch, 'branches');
export const CaretDownFilled = /* @__PURE__ */ editorIcon(Triangle, 'caret-down', { fill: true, rotate: 180 });
export const CaretLeftFilled = /* @__PURE__ */ editorIcon(Triangle, 'caret-left', { fill: true, rotate: -90 });
export const CaretRightFilled = /* @__PURE__ */ editorIcon(Triangle, 'caret-right', { fill: true, rotate: 90 });
export const CaretRightOutlined = /* @__PURE__ */ editorIcon(ChevronRight, 'caret-right');
export const CaretUpFilled = /* @__PURE__ */ editorIcon(Triangle, 'caret-up', { fill: true });
export const CheckCircleOutlined = /* @__PURE__ */ editorIcon(CircleCheck, 'check-circle');
export const CheckOutlined = /* @__PURE__ */ editorIcon(Check, 'check');
export const CloseCircleOutlined = /* @__PURE__ */ editorIcon(CircleX, 'close-circle');
export const CloseOutlined = /* @__PURE__ */ editorIcon(X, 'close');
export const CloudDownloadOutlined = /* @__PURE__ */ editorIcon(CloudDownload, 'cloud-download');
export const CopyOutlined = /* @__PURE__ */ editorIcon(Copy, 'copy');
export const CustomerServiceOutlined = /* @__PURE__ */ editorIcon(Headphones, 'customer-service');
export const DeleteOutlined = /* @__PURE__ */ editorIcon(Trash2, 'delete');
export const DisconnectOutlined = /* @__PURE__ */ editorIcon(Unplug, 'disconnect');
export const DownOutlined = /* @__PURE__ */ editorIcon(ChevronDown, 'down');
export const DownloadOutlined = /* @__PURE__ */ editorIcon(Download, 'download');
export const EditOutlined = /* @__PURE__ */ editorIcon(Pencil, 'edit');
export const EnvironmentOutlined = /* @__PURE__ */ editorIcon(MapPin, 'environment');
export const ExclamationCircleOutlined = /* @__PURE__ */ editorIcon(CircleAlert, 'exclamation-circle');
export const ExportOutlined = /* @__PURE__ */ editorIcon(Upload, 'export');
export const EyeInvisibleOutlined = /* @__PURE__ */ editorIcon(EyeOff, 'eye-invisible');
export const EyeOutlined = /* @__PURE__ */ editorIcon(Eye, 'eye');
export const FileAddOutlined = /* @__PURE__ */ editorIcon(FilePlus, 'file-add');
export const FileTextOutlined = /* @__PURE__ */ editorIcon(FileText, 'file-text');
export const FolderOpenOutlined = /* @__PURE__ */ editorIcon(FolderOpen, 'folder-open');
export const FolderOutlined = /* @__PURE__ */ editorIcon(Folder, 'folder');
export const GatewayOutlined = /* @__PURE__ */ editorIcon(UserRound, 'gateway');
export const HomeFilled = /* @__PURE__ */ editorIcon(House, 'home', { fill: true });
export const HomeOutlined = /* @__PURE__ */ editorIcon(House, 'home');
export const InboxOutlined = /* @__PURE__ */ editorIcon(Inbox, 'inbox');
export const LayoutOutlined = /* @__PURE__ */ editorIcon(PanelsTopLeft, 'layout');
export const LeftOutlined = /* @__PURE__ */ editorIcon(ChevronLeft, 'left');
export const LinkOutlined = /* @__PURE__ */ editorIcon(Link, 'link');
export const Loading3QuartersOutlined = /* @__PURE__ */ editorIcon(LoaderCircle, 'loading3-quarters');
export const LoadingOutlined = /* @__PURE__ */ editorIcon(LoaderCircle, 'loading', { spin: true });
export const PauseOutlined = /* @__PURE__ */ editorIcon(Pause, 'pause');
export const PictureFilled = /* @__PURE__ */ editorIcon(Image, 'picture');
export const PictureOutlined = /* @__PURE__ */ editorIcon(Image, 'picture');
export const PlayCircleOutlined = /* @__PURE__ */ editorIcon(CirclePlay, 'play-circle');
export const PlaySquareOutlined = /* @__PURE__ */ editorIcon(SquarePlay, 'play-square');
export const PlaySquareTwoTone = /* @__PURE__ */ editorIcon(SquarePlay, 'play-square');
export const PlusOutlined = /* @__PURE__ */ editorIcon(Plus, 'plus');
export const TriggerIcon = /* @__PURE__ */ editorIcon(Zap, 'trigger');
export const PlusSquareOutlined = /* @__PURE__ */ editorIcon(SquarePlus, 'plus-square');
export const RedoOutlined = /* @__PURE__ */ editorIcon(Redo2, 'redo');
export const ReloadOutlined = /* @__PURE__ */ editorIcon(RotateCw, 'reload');
export const RightOutlined = /* @__PURE__ */ editorIcon(ChevronRight, 'right');
export const SaveOutlined = /* @__PURE__ */ editorIcon(Save, 'save');
export const ScissorOutlined = /* @__PURE__ */ editorIcon(Scissors, 'scissor');
export const SearchOutlined = /* @__PURE__ */ editorIcon(Search, 'search');
export const SelectOutlined = /* @__PURE__ */ editorIcon(Scan, 'select');
export const SettingOutlined = /* @__PURE__ */ editorIcon(Settings, 'setting');
export const SnippetsOutlined = /* @__PURE__ */ editorIcon(Files, 'snippets');
export const SoundOutlined = /* @__PURE__ */ editorIcon(Volume2, 'sound');
export const StarFilled = /* @__PURE__ */ editorIcon(Star, 'star', { fill: true });
export const StarOutlined = /* @__PURE__ */ editorIcon(Star, 'star');
export const StepBackwardOutlined = /* @__PURE__ */ editorIcon(SkipBack, 'step-backward');
export const StepForwardOutlined = /* @__PURE__ */ editorIcon(SkipForward, 'step-forward');
export const StopOutlined = /* @__PURE__ */ editorIcon(Square, 'stop');
export const SwapOutlined = /* @__PURE__ */ editorIcon(ArrowLeftRight, 'swap');
export const TableOutlined = /* @__PURE__ */ editorIcon(Table, 'table');
export const TagOutlined = /* @__PURE__ */ editorIcon(Tag, 'tag');
export const TeamOutlined = /* @__PURE__ */ editorIcon(UsersRound, 'team');
export const ToolFilled = /* @__PURE__ */ editorIcon(Wrench, 'tool');
export const UndoOutlined = /* @__PURE__ */ editorIcon(Undo2, 'undo');
export const VerticalAlignBottomOutlined = /* @__PURE__ */ editorIcon(AlignEndHorizontal, 'vertical-align-bottom');
export const VerticalAlignMiddleOutlined = /* @__PURE__ */ editorIcon(AlignCenterHorizontal, 'vertical-align-middle');
export const VerticalAlignTopOutlined = /* @__PURE__ */ editorIcon(AlignStartHorizontal, 'vertical-align-top');
export const WarningOutlined = /* @__PURE__ */ editorIcon(TriangleAlert, 'warning');
export const ZoomInOutlined = /* @__PURE__ */ editorIcon(ZoomIn, 'zoom-in');
export const ZoomOutOutlined = /* @__PURE__ */ editorIcon(ZoomOut, 'zoom-out');
export const HolderOutlined = /* @__PURE__ */ editorIcon(GripVertical, 'holder');
export const ExpandAltOutlined = /* @__PURE__ */ editorIcon(Maximize2, 'expand-alt');
export const ShrinkOutlined = /* @__PURE__ */ editorIcon(Minimize2, 'shrink');
