import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function Button({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`slab ${className}`}
      {...props}
    />
  );
}

export function Panel({ title, plain = false, children }: { title: string; plain?: boolean; children: ReactNode }) {
  return (
    <section aria-label={title} className={plain ? undefined : 'bg-panel p-4'}>
      <h2 className={plain ? 'visually-hidden' : 'head mb-3'}>{title}</h2>
      {children}
    </section>
  );
}

export const ErrorText = ({ children }: { children: ReactNode }) => <p role="alert" className="refusal">{children}</p>;
