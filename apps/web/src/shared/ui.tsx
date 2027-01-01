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

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="bg-panel p-4">
      <h2 className="head mb-3">{title}</h2>
      {children}
    </section>
  );
}

export const ErrorText = ({ children }: { children: ReactNode }) => <p role="alert" className="refusal">{children}</p>;
