import React, { useRef } from 'react';

interface OtpInputProps {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  idPrefix?: string;
}

export function OtpInput({
  value,
  onChange,
  disabled = false,
  autoFocus = false,
  idPrefix = 'otp',
}: OtpInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '');

  const focusIndex = (index: number) => {
    const clamped = Math.max(0, Math.min(5, index));
    inputsRef.current[clamped]?.focus();
  };

  const handleChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const nextArr = [...digits];
      nextArr[index] = '';
      onChange(nextArr.join(''));
      return;
    }

    if (cleaned.length > 1) {
      const merged = cleaned.slice(0, 6);
      onChange(merged);
      focusIndex(Math.min(merged.length, 5));
      return;
    }

    const nextArr = [...digits];
    nextArr[index] = cleaned;
    onChange(nextArr.join(''));
    if (index < 5) {
      focusIndex(index + 1);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (!digits[index] && index > 0) {
        const nextArr = [...digits];
        nextArr[index - 1] = '';
        onChange(nextArr.join(''));
        focusIndex(index - 1);
        e.preventDefault();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      focusIndex(index - 1);
    } else if (e.key === 'ArrowRight' && index < 5) {
      focusIndex(index + 1);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted) {
      onChange(pasted);
      focusIndex(Math.min(pasted.length, 5));
    }
  };

  return (
    <div className="grid grid-cols-6 gap-2.5" role="group" aria-label="6-digit authenticator code">
      {digits.map((digit, index) => (
        <input
          key={index}
          id={`${idPrefix}-${index}`}
          ref={(el) => {
            inputsRef.current[index] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          disabled={disabled}
          autoFocus={autoFocus && index === 0}
          value={digit}
          onChange={(e) => handleChange(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={handlePaste}
          aria-label={`Digit ${index + 1}`}
          className="h-12 w-full rounded-lg border border-[#2B3D5A] bg-[#18253C] text-center font-mono text-lg font-semibold text-slate-100 tabular-nums transition-colors focus:border-[#22D3EE] focus:outline-none focus:ring-2 focus:ring-[#22D3EE]/25 disabled:opacity-50"
        />
      ))}
    </div>
  );
}
