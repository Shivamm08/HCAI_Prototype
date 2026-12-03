// FairVoyage UI components (SPEC section 4). Import from 'design/components', not the single files.

export { AIBadge, AboutAIOpenerProvider, useAboutAIOpener, type AIBadgeProps } from './AIBadge';
export { Avatar, type AvatarProps, type AvatarSize, type AvatarSubject } from './Avatar';
export { AvatarStack, type AvatarStackProps } from './AvatarStack';
export { BottomNav, DEFAULT_BOTTOM_NAV, type BottomNavItem, type BottomNavProps } from './BottomNav';
export { Button, ButtonLink, buttonClass, type ButtonLinkProps, type ButtonProps, type ButtonSize, type ButtonVariant } from './Button';
export { Card, type CardProps } from './Card';
export { Chip, type ChipProps, type ChipVariant } from './Chip';
export { CountBadge, Dot, type CountBadgeProps, type DotProps, type DotTone } from './Dot';
export { EmptyState, type EmptyStateProps } from './EmptyState';
export { ExternalLinkButton, isSafeExternalUrl, type ExternalLinkButtonProps } from './ExternalLinkButton';
export { FairnessRing, type FairnessRingProps } from './FairnessRing';
export {
  SearchField,
  SelectField,
  TextArea,
  TextField,
  type SearchFieldProps,
  type SelectFieldProps,
  type SelectOption,
  type TextAreaProps,
  type TextFieldProps,
} from './Field';
export { FitRow, type FitRowProps } from './FitRow';
export { IconButton, IconButtonLink, type IconButtonLinkProps, type IconButtonProps } from './IconButton';
export { InsetRow, type InsetRowProps } from './InsetRow';
export { ListRow, type ListRowProps } from './ListRow';
export { Notice, type NoticeProps, type NoticeTone } from './Notice';
export { OverlayProvider, useModalLayer, useOverlayHost, useOverlayTargets } from './Overlay';
export { ProgressLine, type ProgressLineProps } from './ProgressLine';
export { PageHeader, SectionHeader, type PageHeaderProps, type SectionHeaderProps } from './SectionHeader';
export { Sheet, type SheetProps } from './Sheet';
export { Shimmer, Skeleton, SkeletonText, type ShimmerProps, type SkeletonProps } from './Skeleton';
export { StatusBadge, type StatusBadgeProps } from './StatusBadge';
export { Switch, type SwitchProps } from './Switch';
export { SegmentedControl, Tabs, type SegmentedControlProps, type SegmentedOption, type TabItem, type TabsProps } from './Tabs';
export { ToastProvider, useToast, type ToastAction, type ToastApi, type ToastOptions, type UndoToastOptions } from './Toast';
export { TopBar, type TopBarProps } from './TopBar';
export { VisuallyHidden } from './VisuallyHidden';
export { NamedIcon, SHARED_ICONS, iconFor, type NamedIconProps } from '../icons';
export { cx } from '../cx';
