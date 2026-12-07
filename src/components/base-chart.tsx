import {
  CSSProperties,
  ReactNode,
  Ref,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import useMeasure from "react-use-measure";
import { useVegaEmbed } from "react-vega";
import { vega, type Result, type VisualizationSpec } from "vega-embed";
import { dark, excel } from "vega-themes";
import { LoaderCircle } from "lucide-react";
import { getJson, isAbortError } from "@/helpers/utils";
import { cn } from "@/lib/utils";

// A spec without its chart title, top-level or on a layer (where Altair puts a layered
// chart's), for a container that titles the chart itself.
type ChartSpec = { layer?: ChartSpec[]; title?: unknown };
const withoutTitle = (spec: ChartSpec): ChartSpec => {
  const rest = { ...spec };
  delete rest.title;
  if (rest.layer) rest.layer = rest.layer.map(withoutTitle);
  return rest;
};

// Whether a view loaded its data and got none: no dataset it fetches by URL (the
// `/v1/data.csv` sources) came back with a value. Data rows are long-format, and a cell
// with nothing in it (a point off a raster's extent, say) comes back as rows whose
// `value` is empty, which counts as none. A chart whose data is all inline isn't one
// this can tell about.
const hasValue = (row: Record<string, unknown>) =>
  !("value" in row) || (row.value !== null && row.value !== "");
const hasNoData = ({ view, vgSpec }: Result) => {
  const fetched = (vgSpec.data ?? [])
    .filter((data) => "url" in data)
    .map((data) => data.name);
  return (
    fetched.length > 0 &&
    fetched.every((name) => !view.data(name).some(hasValue))
  );
};

// What to show in place of a view, if anything. A view whose data failed to load is
// left holding whatever its datasets had, so it is told by the failure instead: the API
// answers a selection with no data at all with a 404 (Vega's error message leads with
// the status).
const NO_DATA = "No data for this selection.";
const viewMessage = (embed: Result, loadError: unknown) => {
  if (loadError) {
    return loadError instanceof Error && loadError.message.startsWith("404")
      ? NO_DATA
      : "This chart's data couldn't be loaded.";
  }
  return hasNoData(embed) ? NO_DATA : undefined;
};

// One spec drawn, as either the chart on show or the next one, readying out of sight.
type ChartViewState = {
  key: number;
  // The `spec` prop it was made for, which `onShow` reports.
  source: unknown;
  spec: VisualizationSpec;
  // Set once its data has loaded.
  embed?: Result;
  element?: HTMLDivElement | null;
  message?: string;
};

// Draws a spec, and says so once its data has loaded and it is fit to be shown.
function ChartView({
  className,
  hidden,
  onReady,
  options,
  spec,
  style,
}: {
  className: string;
  hidden: boolean;
  onReady: (
    embed: Result,
    element: HTMLDivElement | null,
    loadError: unknown,
  ) => void;
  options: object;
  spec: VisualizationSpec;
  style: CSSProperties;
}) {
  // The data the view loads is fetched under a signal of its own, aborted when the view
  // goes (superseded or unmounted), so a superseded chart's reads stop rather than run
  // to completion behind the new one. The abort waits a tick: StrictMode's rehearsal
  // unmount is followed at once by a remount, which keeps the view, and its signal.
  const dataRequest = useMemo(() => new AbortController(), []);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      setTimeout(() => {
        if (!mounted.current) dataRequest.abort();
      });
    };
  }, [dataRequest]);

  // The first of its reads to fail, which Vega only logs.
  const loadError = useRef<unknown>(null);
  const loader = useMemo(() => {
    const base = vega.loader({ http: { signal: dataRequest.signal } });
    return {
      ...base,
      http: (...args: Parameters<typeof base.http>) =>
        base.http(...args).catch((error: unknown) => {
          loadError.current ??= error;
          throw error;
        }),
    };
  }, [dataRequest]);

  const ref = useRef<HTMLDivElement>(null);
  const embed = useVegaEmbed({ ref, spec, options: { ...options, loader } });

  useEffect(() => {
    if (!embed) return;
    let cancelled = false;
    // Embedding runs the view once, which starts its data loading; running it again
    // waits for that to finish.
    embed.view.runAsync().then(() => {
      if (!cancelled) onReady(embed, ref.current, loadError.current);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per embedding
  }, [embed]);

  return (
    <div
      className={className}
      ref={ref}
      style={{ ...style, visibility: hidden ? "hidden" : undefined }}
    />
  );
}

export default memo(
  function BaseChart({
    actions = false,
    children,
    className = "",
    endDate,
    hideTitle = false,
    id = "default",
    onShow,
    setEndDate,
    setStartDate,
    spec,
    spinnerClassName = "top-1 left-1",
    startDate,
    padding = 16,
    style = {},
    theme = "light",
  }: {
    actions?: boolean;
    children?: ReactNode;
    className?: string;
    endDate?: string | null;
    hideTitle?: boolean;
    id?: string;
    // Called with the `spec` prop a chart was made for once it is on show, which can lag
    // the current prop while a newer one loads.
    onShow?: (spec: unknown) => void;
    setEndDate?: (date: string | null) => void | null;
    setStartDate?: (date: string | null) => void | null;
    spec: any;
    // Places the spinner shown over a chart while the next one loads (a spinner with
    // nothing to show yet is centered instead).
    spinnerClassName?: string;
    startDate?: string | null;
    padding?: number;
    style?: CSSProperties;
    theme?: "dark" | "light";
  }) {
    const [measureRef, { height, width }] = useMeasure();
    const isMeasured = Boolean(height && width);

    const resizeTimeout: Ref<null | ReturnType<typeof setTimeout>> =
      useRef(null);
    // A new spec doesn't clear the chart on show: it is drawn out of sight and replaces
    // that one only once its data has loaded, with a spinner over the old one meanwhile.
    const nextKey = useRef(0);
    const [shown, setShown] = useState<ChartViewState | null>(null);
    const [pending, setPending] = useState<ChartViewState | null>(null);
    const [fetching, setFetching] = useState(false);
    const loading = fetching || pending !== null;
    const embed = shown?.embed;

    // Read by `onReady`, which a view calls from an effect of its own.
    const pendingKey = useRef<number | null>(null);
    const shownKey = useRef<number | null>(null);

    const queueSpec = (source: unknown, json: ChartSpec) => {
      const key = nextKey.current++;
      pendingKey.current = key;
      setPending({
        key,
        source,
        spec: (hideTitle ? withoutTitle(json) : json) as VisualizationSpec,
      });
    };

    const onReady = (
      view: ChartViewState,
      readyEmbed: Result,
      element: HTMLDivElement | null,
      loadError: unknown,
    ) => {
      const ready = {
        ...view,
        embed: readyEmbed,
        element,
        message: viewMessage(readyEmbed, loadError),
      };
      if (view.key === pendingKey.current) {
        // The pending chart, ready to replace the one on show.
        pendingKey.current = null;
        shownKey.current = view.key;
        setPending(null);
        setShown(ready);
        onShow?.(view.source);
      } else if (view.key === shownKey.current) {
        // The one on show, embedded again (for a new theme, say).
        setShown(ready);
      }
    };

    // vega-themes' dark theme has none of excel's mark and legend settings, so a legend
    // shared by a line and a filled point layer (a strokeDash comparison) draws the
    // point's filled black dots instead of the line's dashes. Borrow excel's, with a
    // symbol stroke that shows on a dark background (Vega's default is dark gray).
    const darkTheme = {
      ...dark,
      background: "transparent",
      line: { strokeWidth: 2 },
      legend: {
        labelBaseline: "middle" as const,
        labelFontSize: 11,
        symbolSize: 50,
        symbolStrokeColor: "#fff",
        symbolType: "square",
      },
    };
    const lightTheme = { ...excel, background: "transparent" };
    const options = {
      mode: "vega-lite",
      actions,
      config: theme === "dark" ? darkTheme : lightTheme,
      padding,
    };

    useEffect(() => {
      // Cancels this spec's fetch when a newer spec (or unmount) supersedes it, so a slow
      // response can neither keep loading nor land over the newer chart.
      const controller = new AbortController();
      if (typeof spec === "string") {
        if (height && width) {
          const loadSpecJson = async () => {
            let specUrl = `${spec}${spec.includes("?") ? "" : "?"}&height=${Math.floor(height)}&width=${Math.floor(width)}`;
            if (startDate) specUrl += `&start_date=${startDate}`;
            if (endDate) specUrl += `&end_date=${endDate}`;
            try {
              const json = await getJson(specUrl, {
                signal: controller.signal,
              });
              if (!controller.signal.aborted) queueSpec(spec, json);
            } catch (error) {
              if (!isAbortError(error)) throw error;
            } finally {
              if (!controller.signal.aborted) setFetching(false);
            }
          };
          setFetching(true);
          // The first spec loads at once; later ones wait for the requests to settle.
          if (shown || pending || resizeTimeout.current) {
            if (resizeTimeout.current) clearTimeout(resizeTimeout.current);
            resizeTimeout.current = setTimeout(() => {
              resizeTimeout.current = null;
              loadSpecJson();
            }, 250);
          } else {
            loadSpecJson();
          }
        }
      } else {
        setFetching(false);
        queueSpec(spec, spec);
      }
      return () => controller.abort();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [spec, isMeasured]);

    useEffect(
      () => () => {
        if (resizeTimeout.current) clearTimeout(resizeTimeout.current);
      },
      [],
    );

    useEffect(() => {
      // Width and height are applied to the live view instead of refetching
      // the spec. With autosize "fit", Vega writes the computed inner width
      // back into the `width` signal, so always set it from the measured
      // container width, never from `view.width()`. For vconcat specs the
      // top-level `height` signal doesn't drive the child heights - the main
      // chart's height lives in `concat_0_height` (stable across specs),
      // while the summary strip's is a hash-named signal (e.g.
      // `view_2d6a0d9e5bbb8eb2_1_height`) that must never be hardcoded. So we
      // probe for `concat_0_height` and either drive it directly or fall
      // back to `view.height()` for non-concat specs.
      let cancelled = false;

      const applySize = async (view: Result["view"]) => {
        if (width && Number.isFinite(width)) {
          view.width(width);
        }
        if (!height || !Number.isFinite(height)) {
          await view.runAsync();
          return;
        }

        let hasConcatHeight = true;
        try {
          view.signal("concat_0_height");
        } catch {
          hasConcatHeight = false;
        }

        if (!hasConcatHeight) {
          view.height(height);
          await view.runAsync();
          return;
        }

        await view.runAsync();
        if (cancelled) return;
        for (let i = 0; i < 2; i++) {
          const svg = shown?.element?.querySelector("svg");
          if (!svg) break;
          const rendered = svg.getBoundingClientRect().height;
          const delta = rendered - height;
          if (Math.abs(delta) <= 1) break;
          const current = view.signal("concat_0_height");
          view.signal("concat_0_height", Math.max(current - delta, 40));
          await view.runAsync();
          if (cancelled) return;
        }
      };

      if (embed?.view) applySize(embed.view);

      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `shown` changes with `embed`
    }, [embed, width, height]);

    useEffect(() => {
      const shownSpec = shown?.spec as { params?: { name: string }[] };
      const signalListeners = {
        date_range: (_signal: any, value: any) => {
          const key = Object.keys(value)[0];
          if (!key) return;
          const [start, end] = value[key].map(
            (timestamp: number) =>
              new Date(timestamp).toISOString().split("T")[0],
          );
          if (setStartDate) setStartDate(start);
          if (setEndDate) setEndDate(end);
        },
      };
      const signalCleanup = {
        date_range: () => {
          if (setStartDate) setStartDate(null);
          if (setEndDate) setEndDate(null);
        },
      };

      for (const signal of Object.keys(signalListeners))
        if (
          shownSpec &&
          !shownSpec?.params?.find(({ name }) => signal === name)
        ) {
          delete (signalListeners as any)[signal];
          if (signal in signalCleanup) (signalCleanup as any)[signal]();
        }

      for (const signal of Object.keys(signalListeners))
        embed?.view.addSignalListener(signal, (signalListeners as any)[signal]);

      return () => {
        for (const signal of Object.keys(signalListeners))
          embed?.view.removeSignalListener(
            signal,
            (signalListeners as any)[signal],
          );
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `shown` changes with `embed`
    }, [embed]);

    useEffect(() => {
      if (shown?.element) {
        const handleDownloadEvent = (e) => {
          if (e.detail.id === id)
            (async () => {
              const imageUrl = await embed?.view.toImageURL(e.detail.type);
              if (imageUrl) {
                const link = document.createElement("a");
                link.setAttribute("href", imageUrl);
                link.setAttribute("target", "_blank");
                link.setAttribute("download", e.detail.filename);
                link.dispatchEvent(new MouseEvent("click"));
              }
            })();
        };
        window.addEventListener("chartDownload", handleDownloadEvent);
        return () => {
          window.removeEventListener("chartDownload", handleDownloadEvent);
        };
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `shown` changes with `embed`
    }, [embed, id]);

    const viewStyle: CSSProperties = {
      height: `${height}px`,
      overflow: "hidden",
      position: "absolute",
      width: `${width}px`,
    };

    return (
      <div
        style={{
          height: "100%",
          position: "relative",
          width: "100%",
          ...style,
        }}
        ref={measureRef}
      >
        {children}
        {/* Keyed so that the pending chart, once ready, stays the same element as it
            becomes the one on show. */}
        {[shown, pending].map(
          (view) =>
            view && (
              <ChartView
                className={className}
                hidden={view !== shown || Boolean(view.message)}
                key={view.key}
                onReady={(readyEmbed, element, loadError) =>
                  onReady(view, readyEmbed, element, loadError)
                }
                options={options}
                spec={view.spec}
                style={viewStyle}
              />
            ),
        )}
        {shown?.message && (
          <div
            className={cn(
              "absolute inset-0 flex items-center justify-center text-sm opacity-70",
              className,
            )}
          >
            {shown.message}
          </div>
        )}
        {loading && (
          <LoaderCircle
            className={cn(
              "pointer-events-none absolute size-5 animate-spin opacity-70",
              // Centered while there is nothing else to show, and out of the way of a
              // chart that is.
              shown
                ? spinnerClassName
                : "top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2",
            )}
          />
        )}
      </div>
    );
  },
  (oldProps, newProps) => {
    return Object.keys(oldProps)
      .filter(
        (key) => key !== "children" && !key.toLowerCase().includes("date"),
      )
      .every((key) => oldProps[key] === newProps[key]);
  },
);
