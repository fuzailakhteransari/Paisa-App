package in.paisa.personal;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

final class BudgetLimits {
    // Matches the persistent limit keys and note/tag normalization in finance.js.
    private static final String NOTE_PREFIX = "paisa:budget:v1:note-or-tag-text-selector:";
    private static final Pattern WORD = Pattern.compile("[\\p{L}\\p{M}\\p{N}]+");
    private static final Pattern NOTE_TAG = Pattern.compile("#?[\\p{L}][\\p{L}\\p{M}\\p{N}_-]*");
    private static final Set<String> STOP_WORDS = new HashSet<>(Arrays.asList(
        "a an the and or to of in on at for from with is was were this that my me i it as by ko ka ki ke k saath sath mein ne se pe par liye diya diye di tha thi itne itna kra kiya kar kr kare hua hui".split(" ")));

    private BudgetLimits() {}

    static List<String> low(JSONObject settings, JSONArray entries, long[] cycle) {
        JSONObject limits = settings.optJSONObject("categoryBudgets");
        Map<String, Long> noteSpending = new LinkedHashMap<>();
        if (limits != null) {
            for (Iterator<String> keys = limits.keys(); keys.hasNext();) {
                String key = keys.next();
                if (key.startsWith(NOTE_PREFIX) && limits.optLong(key) > 0) noteSpending.put(key, 0L);
            }
        }
        long overall = 0;
        Map<String, Long> categorySpending = new HashMap<>();
        for (int i = 0; i < entries.length(); i++) {
            JSONObject entry = entries.optJSONObject(i);
            long date = entry.optLong("date");
            String kind = entry.optString("kind");
            if (date < cycle[0] || date >= cycle[1] || !Ledger.active(entry)
                || !(kind.equals("expense") || kind.equals("refund"))) continue;
            long amount = entry.optLong("amount") * (kind.equals("refund") ? -1 : 1);
            overall += amount;
            String category = entry.optString("category");
            categorySpending.merge(category.isEmpty() ? "Unsorted" : category, amount, Long::sum);
            if (noteSpending.isEmpty()) continue;
            String note = entry.optString("note");
            for (Map.Entry<String, Long> budget : noteSpending.entrySet()) {
                if (matchesNote(note, budget.getKey().substring(NOTE_PREFIX.length()))) {
                    budget.setValue(budget.getValue() + amount);
                }
            }
        }
        List<String> low = new ArrayList<>();
        if (isLow(settings.optLong("monthBudget"), overall)) low.add("overall");
        if (limits != null) {
            for (Iterator<String> keys = limits.keys(); keys.hasNext();) {
                String key = keys.next();
                long spent = key.startsWith(NOTE_PREFIX) ? noteSpending.getOrDefault(key, 0L)
                    : categorySpending.getOrDefault(key, 0L);
                if (isLow(limits.optLong(key), spent)) low.add("limit:" + key);
            }
        }
        return low;
    }

    private static boolean isLow(long limit, long spent) {
        return limit > 0 && limit - spent <= limit / 10;
    }

    private static List<String> words(String value) {
        Matcher matcher = WORD.matcher(Normalizer.normalize(value, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT));
        List<String> result = new ArrayList<>();
        while (matcher.find()) {
            String word = matcher.group();
            result.add(word.equals("petrol") ? "fuel" : word);
        }
        return result;
    }

    private static boolean matchesNote(String note, String target) {
        if (target.isEmpty()) return false;
        if (!target.startsWith("#")) return (" " + String.join(" ", words(note)) + " ").contains(" " + target + " ");
        String key = String.join(" ", words(target));
        Matcher matcher = NOTE_TAG.matcher(note);
        while (matcher.find()) {
            String raw = matcher.group();
            List<String> tokens = words(raw);
            if (!raw.startsWith("#") && STOP_WORDS.containsAll(tokens)) continue;
            if (String.join(" ", tokens).equals(key)) return true;
        }
        return false;
    }
}
