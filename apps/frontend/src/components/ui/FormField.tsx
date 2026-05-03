interface FormFieldProps {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}

export function FormField({ label, required, error, children }: FormFieldProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <label style={{ fontSize: 12, fontWeight: 600, color: '#6B7280' }}>
        {label}
        {required && <span style={{ color: '#C13535', marginLeft: 2 }}>*</span>}
      </label>
      {children}
      {error && <span style={{ fontSize: 11.5, color: '#C13535' }}>{error}</span>}
    </div>
  );
}

export const inputClass =
  'w-full px-[12px] py-[10px] border-[1.5px] border-[#E5E7EB] rounded-[10px] text-[13.5px] text-[#1A1D23] bg-white ' +
  'placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#1A6B4A] ' +
  'transition-all duration-150';

export const selectClass = inputClass + ' cursor-pointer';
