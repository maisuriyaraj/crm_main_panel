"use client";

import { useEffect, useState } from "react";
import { Plus, Search, X } from "lucide-react";

import { notify } from "@/lib/commonFunctions";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { reqToSearchAdInterests } from "@/lib/store/slices/adSetsSlice";
import {
  AD_SET_MAX_AGE,
  AD_SET_MIN_AGE,
  AD_SET_UNAVAILABLE_TEXT,
  COUNTRIES,
  GENDER_LABELS,
  ageLabel,
  ageMaxFromSlider,
  countryName,
  sliderFromAgeMax,
  type AdSetGender,
  type AdSetLocation,
  type AdSetLocationType,
  type AdSetTargeting,
} from "@/lib/ads/ad-sets";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// Who an ad set is aimed at: where, what age, which gender, which interests and
// which languages.
//
// Two of the five are picked from a list the ad platform itself holds, and they
// behave differently on purpose:
//
//   - **Interests** are searched live against the platform every time. The list
//     changes without notice, and an interest id that no longer exists is
//     refused at publish time, so nothing here is remembered between searches.
//   - **Countries** come from a built-in list, because a two-letter country code
//     is the same key every platform uses. Regions and cities are not: each one
//     carries the platform's own key, and OrbitOps has no lookup for those yet,
//     so they are added by key with that said plainly on screen.

const LOCATION_TYPES: { value: AdSetLocationType; label: string }[] = [
  { value: "region", label: "Region or state" },
  { value: "city", label: "City" },
];

const INTEREST_DEBOUNCE_MS = 400;

function Removable({ label, title, onRemove }: { label: string; title?: string; onRemove: () => void }) {
  return (
    <Badge variant="secondary" className="gap-1 pr-1" title={title}>
      <span className="max-w-48 truncate">{label}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label}`}
        className="rounded-sm p-0.5 hover:bg-background/60"
      >
        <X className="size-3" aria-hidden />
      </button>
    </Badge>
  );
}

export function AdSetTargetingFields({
  targeting,
  onChange,
  provider,
  disabled = false,
}: {
  targeting: AdSetTargeting;
  onChange: (next: AdSetTargeting) => void;
  provider: "meta" | "google";
  disabled?: boolean;
}) {
  const dispatch = useAppDispatch();
  const { interests: interestResults, interestsLoading } = useAppSelector((state) => state.adSets);

  const [interestQuery, setInterestQuery] = useState("");
  const [placeType, setPlaceType] = useState<AdSetLocationType>("region");
  const [placeKey, setPlaceKey] = useState("");
  const [placeName, setPlaceName] = useState("");
  const [language, setLanguage] = useState("");

  // The search waits for typing to stop before it asks: every call here is a
  // call on the organization's own rate limit at the ad platform.
  useEffect(() => {
    const query = interestQuery.trim();
    if (query.length < 2) return;
    const timer = setTimeout(() => {
      dispatch(reqToSearchAdInterests({ data: { provider, query } }));
    }, INTEREST_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [dispatch, interestQuery, provider]);

  const set = (change: Partial<AdSetTargeting>) => onChange({ ...targeting, ...change });

  const addLocation = (location: AdSetLocation) => {
    const already = targeting.locations.some((entry) => entry.type === location.type && entry.key === location.key);
    if (already) return;
    set({ locations: [...targeting.locations, location] });
  };

  const removeLocation = (index: number) =>
    set({ locations: targeting.locations.filter((_, position) => position !== index) });

  const addPlace = () => {
    const key = placeKey.trim();
    if (!key) {
      notify("Enter the platform's own key for that place.", { type: "error" });
      return;
    }
    addLocation({ type: placeType, key, name: placeName.trim() || null });
    setPlaceKey("");
    setPlaceName("");
  };

  const addLanguageKey = () => {
    const value = language.trim();
    if (!value) return;
    if (targeting.languages.includes(value)) {
      setLanguage("");
      return;
    }
    set({ languages: [...targeting.languages, value] });
    setLanguage("");
  };

  const unusedCountries = COUNTRIES.filter(
    (country) => !targeting.locations.some((entry) => entry.type === "country" && entry.key === country.code),
  );

  const interestsUnavailable = interestResults && !interestResults.available;

  return (
    <div className="space-y-6">
      {/* ─── Where ─────────────────────────────────────────────────────── */}
      <div className="space-y-2">
        <Label>Locations</Label>
        <p className="text-xs text-muted-foreground">
          At least one. A country is enough on its own; add a region or a city only if you have its key
          from the ad platform.
        </p>

        <div className="flex flex-wrap gap-2">
          {targeting.locations.length === 0 && (
            <span className="text-sm text-muted-foreground">Nowhere chosen yet.</span>
          )}
          {targeting.locations.map((location, index) => (
            <Removable
              key={`${location.type}:${location.key}`}
              label={location.type === "country" ? countryName(location.key) : location.name || location.key}
              title={`${location.type} · ${location.key}`}
              onRemove={() => removeLocation(index)}
            />
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="ad-set-country" className="text-xs font-normal text-muted-foreground">
              Add a country
            </Label>
            <Select
              disabled={disabled || unusedCountries.length === 0}
              value=""
              onValueChange={(code) => addLocation({ type: "country", key: code, name: countryName(code) })}
            >
              <SelectTrigger id="ad-set-country" className="w-56">
                <SelectValue placeholder="Choose a country" />
              </SelectTrigger>
              <SelectContent>
                {unusedCountries.map((country) => (
                  <SelectItem key={country.code} value={country.code}>
                    {country.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed p-3">
          <div className="space-y-1">
            <Label htmlFor="ad-set-place-type" className="text-xs font-normal text-muted-foreground">
              Or add a place by key
            </Label>
            <Select
              disabled={disabled}
              value={placeType}
              onValueChange={(value) => setPlaceType(value as AdSetLocationType)}
            >
              <SelectTrigger id="ad-set-place-type" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOCATION_TYPES.map((entry) => (
                  <SelectItem key={entry.value} value={entry.value}>
                    {entry.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ad-set-place-key" className="text-xs font-normal text-muted-foreground">
              Platform key
            </Label>
            <Input
              id="ad-set-place-key"
              disabled={disabled}
              value={placeKey}
              onChange={(event) => setPlaceKey(event.target.value)}
              placeholder="e.g. 2420605"
              className="w-40"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ad-set-place-name" className="text-xs font-normal text-muted-foreground">
              Name (optional)
            </Label>
            <Input
              id="ad-set-place-name"
              disabled={disabled}
              value={placeName}
              onChange={(event) => setPlaceName(event.target.value)}
              placeholder="e.g. Surat"
              className="w-44"
            />
          </div>
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={addPlace}>
            <Plus className="size-4" aria-hidden /> Add
          </Button>
          <p className="basis-full text-xs text-muted-foreground">
            OrbitOps can&apos;t search the platform&apos;s own list of regions and cities yet, so their keys have
            to be copied from the ad platform. A wrong key is refused when the ad set is published.
          </p>
        </div>
      </div>

      {/* ─── Age ────────────────────────────────────────────────────────── */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <Label htmlFor="ad-set-age">Age</Label>
          <span className="text-sm font-medium">{ageLabel(targeting.age_min, targeting.age_max)}</span>
        </div>
        <Slider
          id="ad-set-age"
          disabled={disabled}
          min={AD_SET_MIN_AGE}
          max={AD_SET_MAX_AGE}
          step={1}
          value={[targeting.age_min, sliderFromAgeMax(targeting.age_max)]}
          onValueChange={([min, max]) => set({ age_min: min, age_max: ageMaxFromSlider(max) })}
          aria-label={`Age range, ${ageLabel(targeting.age_min, targeting.age_max)}`}
        />
        <p className="text-xs text-muted-foreground">
          {AD_SET_MIN_AGE} is the youngest the ad platforms allow.{" "}
          {targeting.age_max === null
            ? `At ${AD_SET_MAX_AGE}+ there is no upper limit, so everybody older is included.`
            : `Pull the right-hand end to ${AD_SET_MAX_AGE}+ to include everybody older.`}
        </p>
      </div>

      {/* ─── Gender ─────────────────────────────────────────────────────── */}
      <div className="space-y-2">
        <Label htmlFor="ad-set-gender">Gender</Label>
        <Select
          disabled={disabled}
          value={targeting.gender}
          onValueChange={(value) => set({ gender: value as AdSetGender })}
        >
          <SelectTrigger id="ad-set-gender" className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(GENDER_LABELS) as AdSetGender[]).map((key) => (
              <SelectItem key={key} value={key}>
                {GENDER_LABELS[key]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* ─── Interests ──────────────────────────────────────────────────── */}
      <div className="space-y-2">
        <Label htmlFor="ad-set-interests">Interests</Label>
        <p className="text-xs text-muted-foreground">
          Optional. Searched in the ad platform&apos;s own list as you type, so the list is always current.
        </p>

        <div className="flex flex-wrap gap-2">
          {targeting.interests.map((interest, index) => (
            <Removable
              key={interest.id}
              label={interest.name}
              title={`Platform id ${interest.id}`}
              onRemove={() => set({ interests: targeting.interests.filter((_, position) => position !== index) })}
            />
          ))}
        </div>

        <div className="relative">
          <Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input
            id="ad-set-interests"
            disabled={disabled}
            className="pl-8"
            value={interestQuery}
            onChange={(event) => setInterestQuery(event.target.value)}
            placeholder="Search interests, e.g. paint"
          />
        </div>

        {interestsLoading && <p className="text-xs text-muted-foreground">Searching the ad platform…</p>}

        {!interestsLoading && interestsUnavailable && (
          <p className="text-xs text-muted-foreground">
            {interestResults?.message ??
              (interestResults?.unavailable_reason
                ? AD_SET_UNAVAILABLE_TEXT[interestResults.unavailable_reason]
                : undefined) ??
              "The ad platform's interest list can't be searched right now."}{" "}
            You can still finish and save this ad set without interests.
          </p>
        )}

        {!interestsLoading && interestResults?.available && interestResults.data.length === 0 && (
          <p className="text-xs text-muted-foreground">Nothing matched &ldquo;{interestResults.query}&rdquo;.</p>
        )}

        {!interestsLoading && interestResults?.available && interestResults.data.length > 0 && (
          <ul className="max-h-48 space-y-1 overflow-y-auto rounded-lg border p-2">
            {interestResults.data.map((result) => {
              const chosen = targeting.interests.some((entry) => entry.id === result.id);
              return (
                <li key={result.id}>
                  <button
                    type="button"
                    disabled={disabled || chosen}
                    onClick={() =>
                      set({ interests: [...targeting.interests, { id: result.id, name: result.name }] })
                    }
                    className="flex w-full items-baseline justify-between gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-muted disabled:opacity-50"
                  >
                    <span className="min-w-0">
                      <span className="truncate">{result.name}</span>
                      {result.path.length > 0 && (
                        <span className="ml-2 text-xs text-muted-foreground">{result.path.join(" › ")}</span>
                      )}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {chosen ? "Added" : result.audience_label ?? ""}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* ─── Languages ──────────────────────────────────────────────────── */}
      <div className="space-y-2">
        <Label htmlFor="ad-set-language">Languages</Label>
        <p className="text-xs text-muted-foreground">
          Optional, and best left empty: with nothing here the ad reaches every language.
        </p>
        <div className="flex flex-wrap gap-2">
          {targeting.languages.map((value, index) => (
            <Removable
              key={value}
              label={value}
              onRemove={() => set({ languages: targeting.languages.filter((_, position) => position !== index) })}
            />
          ))}
        </div>
        <div className="flex items-end gap-2">
          <Input
            id="ad-set-language"
            disabled={disabled}
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            placeholder="Platform language key"
            className="w-56"
          />
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={addLanguageKey}>
            <Plus className="size-4" aria-hidden /> Add
          </Button>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="cursor-help pb-2 text-xs text-muted-foreground underline decoration-dotted">
                  Which key?
                </span>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">
                Meta identifies a language by its own numeric locale id rather than a code like
                &ldquo;en&rdquo;. OrbitOps has no language picker yet, so the id has to come from Meta; anything
                that isn&apos;t one of its ids is left out when the ad set is published.
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      </div>
    </div>
  );
}
