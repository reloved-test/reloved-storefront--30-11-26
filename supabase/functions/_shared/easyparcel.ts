const stateCodes: Record<string, string> = {
  Johor: "jhr",
  Kedah: "kdh",
  Kelantan: "ktn",
  Melaka: "mlk",
  "Negeri Sembilan": "nsn",
  Pahang: "phg",
  Perak: "prk",
  Perlis: "pls",
  "Penang": "png",
  "Pulau Pinang": "png",
  Selangor: "sgr",
  Terengganu: "trg",
  "Kuala Lumpur": "kul",
  "Putrajaya": "pjy",
  "Putra Jaya": "pjy",
  Sarawak: "srw",
  Sabah: "sbh",
  Labuan: "lbn",
};

const tierWeights: Record<string, number> = {
  small: 1,
  medium: 3,
  large: 5,
  extra_large: 10,
};

export function easyParcelStateCode(state: string) {
  const code = stateCodes[state];
  if (!code) throw new Error("Unsupported Malaysian state.");
  return code;
}

export function declaredWeight(tier: string) {
  const weight = tierWeights[tier];
  if (!weight) throw new Error("Unsupported parcel weight tier.");
  return weight;
}

export async function easyParcelRequest(
  action: string,
  bulk: Record<string, string>[],
  extra: Record<string, string> = {},
) {
  const apiKey = Deno.env.get("EASYPARCEL_API_KEY");
  if (!apiKey) throw new Error("EasyParcel Individual API is not configured.");
  const baseUrl = "http://demo.connect.easyparcel.my/";
  const body = new URLSearchParams();
  body.set("api", apiKey);
  for (const [key, value] of Object.entries(extra)) body.set(key, value);
  bulk.forEach((item, index) => {
    for (const [key, value] of Object.entries(item)) {
      body.set(`bulk[${index}][${key}]`, value);
    }
  });

  const response = await fetch(`${baseUrl}?ac=${encodeURIComponent(action)}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) throw new Error(`EasyParcel request failed with HTTP ${response.status}.`);
  const result = await response.json();
  if (result?.api_status !== "Success") {
    throw new Error(typeof result?.error_remark === "string" && result.error_remark
      ? result.error_remark
      : "EasyParcel rejected the request.");
  }
  return result;
}

export function isEastMalaysia(state: string) {
  return ["Sabah", "Sarawak", "Labuan"].includes(state);
}
