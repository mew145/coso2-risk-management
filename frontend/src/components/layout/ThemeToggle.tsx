import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@hooks/useTheme';
import { Button } from '@components/ui/button';

export function ThemeToggle() {
  const { isDark, toggle } = useTheme();
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label="Cambiar tema">
      {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </Button>
  );
}
