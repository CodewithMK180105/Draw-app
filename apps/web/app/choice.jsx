import * as Select from "@radix-ui/react-select";
export default function Choice({ label, value, options, change }) {
  return (
    <Select.Root value={String(value)} onValueChange={change}>
      <Select.Trigger className="choice" aria-label={label}>
        <Select.Value placeholder={label} />
        <Select.Icon>⌄</Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          className={
            "options " + (document.querySelector(".km.night") ? "dim" : "")
          }
          position="popper"
          sideOffset={6}
          collisionPadding={10}
        >
          <Select.Viewport>
            {Object.entries(options).map(([v, name]) => (
              <Select.Item key={v} value={v}>
                <Select.ItemText>{name}</Select.ItemText>
                <Select.ItemIndicator>✓</Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
