import {useState} from "react"
import * as Select from "@radix-ui/react-select";
export default function Choice({ label, value, options, change, container }) {
  const [trigger,ref]=useState(null)
  return (
    <Select.Root value={String(value)} onValueChange={change}>
      <Select.Trigger ref={ref} className="choice" aria-label={label}>
        <Select.Value placeholder={label} />
        <Select.Icon>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M4 6l4 4 4-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal container={container||trigger?.closest("dialog")}>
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
