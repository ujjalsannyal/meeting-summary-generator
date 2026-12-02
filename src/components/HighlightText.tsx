import { tokenizeHighlight } from "../lib/search";

interface HighlightTextProps {
  text: string;
  query?: string;
  className?: string;
}

export function HighlightText({ text, query = "", className = "" }: HighlightTextProps) {
  if (!query.trim()) {
    return <span className={className}>{text}</span>;
  }

  const tokens = tokenizeHighlight(text, query);
  return (
    <span className={className}>
      {tokens.map((token, i) =>
        token.match ? (
          <mark
            key={i}
            className="bg-blue-600/15 text-blue-900 dark:bg-blue-400/25 dark:text-blue-100 rounded-xs px-0.5"
          >
            {token.text}
          </mark>
        ) : (
          <span key={i}>{token.text}</span>
        )
      )}
    </span>
  );
}
