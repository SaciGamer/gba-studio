import { ConfigProvider, theme } from 'antd';
import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';

export const EventEditorPermissions = createContext({ structureLocked: false, fieldsDisabled: false });
export const useEventEditorPermissions = () => useContext(EventEditorPermissions);

/** Lock the controls, while leaving event headers and tabs available for inspection. */
export function EventFields({ children }: { children: ReactNode }) {
  const { fieldsDisabled } = useEventEditorPermissions();
  const { componentDisabled } = ConfigProvider.useConfig();
  const { token } = theme.useToken();
  const disabled = fieldsDisabled || componentDisabled;
  const style = { border: 0, padding: 0, margin: 0, minWidth: 0,
    '--gba-event-disabled-text': token.colorTextDisabled,
    '--gba-event-disabled-bg': token.colorBgContainerDisabled,
    '--gba-event-disabled-border': token.colorBorder,
  } as CSSProperties;
  return <ConfigProvider componentDisabled={disabled}><fieldset
    className={disabled ? 'gba-event-fields-disabled' : undefined} aria-disabled={disabled || undefined}
    disabled={disabled} {...{ inert: disabled ? '' : undefined }} style={style}>
    {children}
  </fieldset></ConfigProvider>;
}
