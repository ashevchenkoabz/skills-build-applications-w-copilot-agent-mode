import { CapabilityCard } from './CapabilityCard.js';
import { getJson } from '../api/client.js';

type Suggestion = { title: string; focus?: string; reason?: string };
const loadSuggestions = async () => (
  await getJson<{ suggestions: Suggestion[] }>(`/api/workouts/suggestions/${encodeURIComponent('mona@example.com')}`)
).suggestions;

export default function Workouts() {
  return (
    <CapabilityCard
      title="Workout suggestions"
      description="Recommend workouts from activity patterns."
      emptyMessage="No workout suggestions found."
      loadItems={loadSuggestions}
      renderItems={(suggestions) => (
        <ul className="list-group">
          {suggestions.map((suggestion) => (
            <li className="list-group-item" key={suggestion.title}>
              <strong>{suggestion.title}</strong>
              {suggestion.focus ? ` - ${suggestion.focus}` : ''}
              {suggestion.reason ? <p className="mb-0">{suggestion.reason}</p> : null}
            </li>
          ))}
        </ul>
      )}
    />
  );
}
