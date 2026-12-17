import { cn } from '~/utils/classname';

type FormCardProps = {
  title?: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
};

export function FormCard(props: FormCardProps) {
  const { title, description, children, className } = props;

  return (
    <section className="min-w-0">
      {title ? (
        <div className="mb-2.5 px-0.5">
          <h3 className="text-[13px] text-text-secondary">{title}</h3>
          {description ? (
            <p className="mt-0.5 text-pretty text-[12px] text-text-tertiary">
              {description}
            </p>
          ) : null}
        </div>
      ) : null}
      <div
        className={cn(
          'space-y-5 rounded-2xl border border-border/60 bg-surface p-5',
          className
        )}
      >
        {children}
      </div>
    </section>
  );
}
