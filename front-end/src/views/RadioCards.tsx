export function RadioCards({ name, label, options, initial, required = false }: {
  name: string; label: string; options: [string, string][]; initial?: string; required?: boolean
}) {
  return (
    <fieldset id={name} className="radio-field">
      <legend>{label}</legend>
      <div className="radio-cards">
        {options.map(([value, text]) => <label key={value}>
          <input type="radio" name={name} value={value} defaultChecked={initial === value} required={required} />
          <span>{text}</span>
        </label>)}
      </div>
    </fieldset>
  )
}