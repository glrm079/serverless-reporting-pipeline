export type DimensionMap = Record<string, string | number | boolean>;

export interface EmitMetricOptions {
  namespace?: string;
  unit?:
    | "Count"
    | "Seconds"
    | "Milliseconds"
    | "Bytes"
    | "Kilobytes"
    | "Megabytes"
    | "Gigabytes"
    | "Terabytes"
    | "None";
  dimensions?: DimensionMap;
}

export function emitMetric(
  metricName: string,
  value: number,
  opts: EmitMetricOptions = {}
): void {
  const namespace =
    opts.namespace ?? process.env.METRICS_NAMESPACE ?? "ServerlessReporting";
  const unit = opts.unit ?? "Count";
  const dims = opts.dimensions ?? {};

  if (
    !("functionName" in dims) &&
    typeof process !== "undefined" &&
    process.env.AWS_LAMBDA_FUNCTION_NAME
  ) {
    dims["functionName"] = process.env.AWS_LAMBDA_FUNCTION_NAME;
  }

  const dimensionKeys = Object.keys(dims);

  const metricDescriptor = {
    Namespace: namespace,
    Metrics: [{ Name: metricName, Unit: unit }],
    Dimensions: [dimensionKeys],
  };

  const payload: any = {
    _aws: {
      Timestamp: Date.now(),
      CloudWatchMetrics: [[metricDescriptor]],
    },
  };

  for (const k of dimensionKeys) {
    const v = dims[k];
    payload[k] = typeof v === "string" ? v : String(v);
  }

  payload[metricName] = value;

  console.log(JSON.stringify(payload));
}
