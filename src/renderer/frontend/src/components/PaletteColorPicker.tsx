import { ColorPicker } from 'antd';

interface Props {
  color: string;
  label: string;
  width?: number;
  transparent?: boolean;
  onChange: (color: string) => void;
}

export default function PaletteColorPicker({ color, label, width, transparent, onChange }: Props) {
  return (
    <ColorPicker value={color} disabledAlpha rootClassName="gba-palette-color-picker" onChange={value => onChange(value.toHexString())}>
      <button type="button" aria-label={label} style={{
        display: 'block',
        width: width ?? '100%',
        height: 48,
        padding: 0,
        overflow: 'hidden',
        cursor: 'pointer',
        borderRadius: 4,
        border: '1px solid rgba(127,127,127,.45)',
        backgroundImage: transparent ? 'linear-gradient(45deg, #ddd 25%, transparent 25%), linear-gradient(-45deg, #ddd 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ddd 75%), linear-gradient(-45deg, transparent 75%, #ddd 75%)' : undefined,
        backgroundSize: transparent ? '12px 12px' : undefined,
        backgroundPosition: transparent ? '0 0, 0 6px, 6px -6px, -6px 0' : undefined,
      }}>
        <span style={{ display: 'block', width: '100%', height: '100%', background: color }} />
      </button>
    </ColorPicker>
  );
}
