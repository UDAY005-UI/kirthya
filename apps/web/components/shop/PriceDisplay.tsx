import { formatInr } from "../../lib/format";

interface Props {
  paise: number;
  prefix?: string;
  className?: string;
  testId?: string;
}

export default function PriceDisplay({ paise, prefix, className, testId }: Props) {
  return (
    <span className={className}>
      {prefix ? `${prefix} ` : ""}
      <span data-testid={testId}>{formatInr(paise)}</span>
    </span>
  );
}