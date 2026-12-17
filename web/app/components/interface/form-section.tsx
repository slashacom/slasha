type FormSectionProps = {
  title: string;
  description: string;
  children: React.ReactNode;
};

export function FormSection(props: FormSectionProps) {
  const { title, description, children } = props;

  return (
    <section className="space-y-5">
      <div>
        <h3 className="text-[13px] text-text-secondary">{title}</h3>
        <p className="mt-0.5 text-[12px] text-text-tertiary">{description}</p>
      </div>
      {children}
    </section>
  );
}
