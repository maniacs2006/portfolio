import { Fragment } from 'react';

export function BreakableTitle({ text }: { text: string }) {
  const parts = text.split('_');
  if (parts.length === 1) {
    return <>{text}</>;
  }

  return (
    <>
      {parts.map((part, idx) => (
        <Fragment key={`${part}-${idx}`}>
          {part}
          {idx < parts.length - 1 && (
            <>
              _<wbr />
            </>
          )}
        </Fragment>
      ))}
    </>
  );
}
