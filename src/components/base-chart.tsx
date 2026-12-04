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
import { dark, excel } from "vega-themes";
import { getJson, isAbortError } from "@/helpers/utils";

// A spec without its chart title, top-level or on a layer (where Altair puts a layered
// chart's), for a container that titles the chart itself.
type ChartSpec = { layer?: ChartSpec[]; title?: unknown };
const withoutTitle = (spec: ChartSpec): ChartSpec => {
  const rest = { ...spec };
  delete rest.title;
  if (rest.layer) rest.layer = rest.layer.map(withoutTitle);
  return rest;
};

export default memo(
  function BaseChart({
    actions = false,
    children,
    className = "",
    endDate,
    hideTitle = false,
    id = "default",
    setEndDate,
    setStartDate,
    spec,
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
    setEndDate?: (date: string | null) => void | null;
    setStartDate?: (date: string | null) => void | null;
    spec: any;
    startDate?: string | null;
    padding?: number;
    style?: CSSProperties;
    theme?: "dark" | "light";
  }) {
    const [measureRef, { height, width }] = useMeasure();
    const isMeasured = Boolean(height && width);

    const resizeTimeout: Ref<null | ReturnType<typeof setTimeout>> =
      useRef(null);
    const [specJson, setSpecJson] = useState<any>(
      typeof spec === "string" ? null : spec,
    );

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

    // The data a spec's view loads (its `/v1/data.csv` sources) is fetched under a signal
    // of its own, aborted as soon as the spec is replaced or the chart unmounted, so a
    // superseded chart's reads stop rather than run to completion behind the new one.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one controller per spec
    const dataRequest = useMemo(() => new AbortController(), [specJson]);
    useEffect(() => () => dataRequest.abort(), [dataRequest]);

    const vegaRef = useRef<HTMLDivElement>(null);
    const embed = useVegaEmbed({
      ref: vegaRef,
      spec: specJson,
      options: {
        mode: "vega-lite",
        actions,
        config: theme === "dark" ? darkTheme : lightTheme,
        loader: { http: { signal: dataRequest.signal } },
        padding,
      },
    });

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
              if (!controller.signal.aborted)
                setSpecJson(hideTitle ? withoutTitle(json) : json);
            } catch (error) {
              if (!isAbortError(error)) throw error;
            }
          };
          if (specJson || resizeTimeout.current) {
            setSpecJson(null);
            if (resizeTimeout.current) clearTimeout(resizeTimeout.current);
            resizeTimeout.current = setTimeout(loadSpecJson, 250);
          } else {
            loadSpecJson();
          }
        }
      } else {
        setSpecJson(hideTitle ? withoutTitle(spec) : spec);
      }
      return () => controller.abort();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [spec, isMeasured]);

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

      const applySize = async (view: NonNullable<typeof embed>["view"]) => {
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
          const svg = vegaRef.current?.querySelector("svg");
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
    }, [embed, width, height]);

    useEffect(() => {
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
          specJson &&
          !specJson?.params?.find(({ name }: any) => signal === name)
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
    }, [embed]);

    useEffect(() => {
      if (vegaRef.current) {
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
    }, [embed, id]);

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
        {specJson ? (
          <div
            style={{
              height: `${height}px`,
              overflow: "hidden",
              position: "absolute",
              width: `${width}px`,
            }}
            className={className}
            ref={vegaRef}
          ></div>
        ) : null}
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
