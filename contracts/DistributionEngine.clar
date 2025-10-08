(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-RECIPIENT u101)
(define-constant ERR-INVALID-AMOUNT u102)
(define-constant ERR-INVALID-RULE u103)
(define-constant ERR-INACTIVE-DISTRIBUTION u104)
(define-constant ERR-INSUFFICIENT-BALANCE u105)
(define-constant ERR-ALREADY-DISTRIBUTED u106)
(define-constant ERR-ORACLE-NOT-SET u107)
(define-constant ERR-REGISTRY-NOT-SET u108)
(define-constant ERR-TOKEN-NOT-SET u109)
(define-constant ERR-INVALID-TIMESTAMP u110)
(define-constant ERR-INVALID-PERIOD u111)
(define-constant ERR-INVALID-THRESHOLD u112)
(define-constant ERR-DISTRIBUTION-NOT-FOUND u113)
(define-constant ERR-INVALID-STATUS u114)
(define-constant ERR-MAX-DISTRIBUTIONS-EXCEEDED u115)
(define-constant ERR-INVALID-NEEDS-SCORE u116)
(define-constant ERR-INVALID-REGION u117)
(define-constant ERR-INVALID-CATEGORY u118)
(define-constant ERR-PAUSED u119)
(define-constant ERR-INVALID-MULTIPLIER u120)
(define-data-var next-distribution-id uint u0)
(define-data-var max-distributions uint u10000)
(define-data-var admin principal tx-sender)
(define-data-var paused bool false)
(define-data-var oracle-contract (optional principal) none)
(define-data-var registry-contract (optional principal) none)
(define-data-var token-contract (optional principal) none)
(define-data-var base-amount uint u100)
(define-data-var distribution-period uint u144)
(define-map distributions
  uint
  {
    recipient: principal,
    amount: uint,
    timestamp: uint,
    rule-id: uint,
    status: bool,
    needs-score: uint,
    region: (string-utf8 50),
    category: (string-utf8 50),
    multiplier: uint
  }
)
(define-map distribution-rules
  uint
  {
    min-needs-score: uint,
    base-multiplier: uint,
    period: uint,
    active: bool,
    threshold: uint,
    region-filter: (optional (string-utf8 50)),
    category-filter: (optional (string-utf8 50))
  }
)
(define-map last-distributions
  principal
  uint
)
(define-read-only (get-distribution (id uint))
  (map-get? distributions id)
)
(define-read-only (get-distribution-rule (id uint))
  (map-get? distribution-rules id)
)
(define-read-only (get-last-distribution (recipient principal))
  (map-get? last-distributions recipient)
)
(define-read-only (is-paused)
  (var-get paused)
)
(define-private (validate-recipient (recipient principal))
  (if (is-eq recipient tx-sender) (err ERR-NOT-AUTHORIZED) (ok true))
)
(define-private (validate-amount (amount uint))
  (if (> amount u0) (ok true) (err ERR-INVALID-AMOUNT))
)
(define-private (validate-rule (rule uint))
  (match (map-get? distribution-rules rule)
    r (if (get active r) (ok true) (err ERR-INACTIVE-DISTRIBUTION))
    (err ERR-INVALID-RULE)
  )
)
(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height) (ok true) (err ERR-INVALID-TIMESTAMP))
)
(define-private (validate-period (period uint))
  (if (> period u0) (ok true) (err ERR-INVALID-PERIOD))
)
(define-private (validate-threshold (threshold uint))
  (if (and (> threshold u0) (<= threshold u100)) (ok true) (err ERR-INVALID-THRESHOLD))
)
(define-private (validate-needs-score (score uint))
  (if (and (>= score u0) (<= score u100)) (ok true) (err ERR-INVALID-NEEDS-SCORE))
)
(define-private (validate-region (region (string-utf8 50)))
  (if (and (> (len region) u0) (<= (len region) u50)) (ok true) (err ERR-INVALID-REGION))
)
(define-private (validate-category (category (string-utf8 50)))
  (if (and (> (len category) u0) (<= (len category) u50)) (ok true) (err ERR-INVALID-CATEGORY))
)
(define-private (validate-multiplier (multiplier uint))
  (if (and (> multiplier u0) (<= multiplier u10)) (ok true) (err ERR-INVALID-MULTIPLIER))
)
(define-private (validate-admin)
  (if (is-eq tx-sender (var-get admin)) (ok true) (err ERR-NOT-AUTHORIZED))
)
(define-private (validate-not-paused)
  (if (not (var-get paused)) (ok true) (err ERR-PAUSED))
)
(define-private (call-oracle (recipient principal))
  (match (var-get oracle-contract)
    o (contract-call? o get-eligibility recipient)
    (err ERR-ORACLE-NOT-SET)
  )
)
(define-private (check-registry (recipient principal))
  (match (var-get registry-contract)
    r (contract-call? r is-registered recipient)
    (err ERR-REGISTRY-NOT-SET)
  )
)
(define-private (transfer-token (amount uint) (recipient principal))
  (match (var-get token-contract)
    t (contract-call? t transfer amount tx-sender recipient none)
    (err ERR-TOKEN-NOT-SET)
  )
)
(define-public (set-oracle-contract (contract principal))
  (begin
    (try! (validate-admin))
    (var-set oracle-contract (some contract))
    (ok true)
  )
)
(define-public (set-registry-contract (contract principal))
  (begin
    (try! (validate-admin))
    (var-set registry-contract (some contract))
    (ok true)
  )
)
(define-public (set-token-contract (contract principal))
  (begin
    (try! (validate-admin))
    (var-set token-contract (some contract))
    (ok true)
  )
)
(define-public (set-base-amount (amount uint))
  (begin
    (try! (validate-admin))
    (try! (validate-amount amount))
    (var-set base-amount amount)
    (ok true)
  )
)
(define-public (set-distribution-period (period uint))
  (begin
    (try! (validate-admin))
    (try! (validate-period period))
    (var-set distribution-period period)
    (ok true)
  )
)
(define-public (pause)
  (begin
    (try! (validate-admin))
    (var-set paused true)
    (ok true)
  )
)
(define-public (unpause)
  (begin
    (try! (validate-admin))
    (var-set paused false)
    (ok true)
  )
)
(define-public (create-rule (min-score uint) (multiplier uint) (period uint) (threshold uint) (region (optional (string-utf8 50))) (category (optional (string-utf8 50))))
  (let ((next-id (var-get next-distribution-id)))
    (try! (validate-admin))
    (try! (validate-needs-score min-score))
    (try! (validate-multiplier multiplier))
    (try! (validate-period period))
    (try! (validate-threshold threshold))
    (match region r (try! (validate-region r)) true)
    (match category c (try! (validate-category c)) true)
    (map-set distribution-rules next-id
      {
        min-needs-score: min-score,
        base-multiplier: multiplier,
        period: period,
        active: true,
        threshold: threshold,
        region-filter: region,
        category-filter: category
      }
    )
    (var-set next-distribution-id (+ next-id u1))
    (ok next-id)
  )
)
(define-public (update-rule (rule-id uint) (active bool))
  (begin
    (try! (validate-admin))
    (match (map-get? distribution-rules rule-id)
      r (map-set distribution-rules rule-id (merge r { active: active }))
      (err ERR-INVALID-RULE)
    )
    (ok true)
  )
)
(define-public (distribute (recipient principal) (rule-id uint) (needs-score uint) (region (string-utf8 50)) (category (string-utf8 50)))
  (let (
    (next-id (var-get next-distribution-id))
    (last-ts (default-to u0 (map-get? last-distributions recipient)))
    (rule (unwrap! (map-get? distribution-rules rule-id) (err ERR-INVALID-RULE)))
    (period (get period rule))
    (multiplier (get base-multiplier rule))
    (amount (* (var-get base-amount) multiplier))
    (current-ts block-height)
  )
    (try! (validate-not-paused))
    (try! (validate-recipient recipient))
    (try! (validate-rule rule-id))
    (try! (validate-needs-score needs-score))
    (try! (validate-region region))
    (try! (validate-category category))
    (asserts! (>= needs-score (get min-needs-score rule)) (err ERR-INVALID_NEEDS_SCORE))
    (match (get region-filter rule)
      rf (asserts! (is-eq rf region) (err ERR-INVALID_REGION))
      true
    )
    (match (get category-filter rule)
      cf (asserts! (is-eq cf category) (err ERR-INVALID_CATEGORY))
      true
    )
    (asserts! (>= current-ts (+ last-ts period)) (err ERR_ALREADY_DISTRIBUTED))
    (asserts! (< next-id (var-get max-distributions)) (err ERR_MAX_DISTRIBUTIONS_EXCEEDED))
    (try! (as-contract (transfer-token amount recipient)))
    (map-set distributions next-id
      {
        recipient: recipient,
        amount: amount,
        timestamp: current-ts,
        rule-id: rule-id,
        status: true,
        needs-score: needs-score,
        region: region,
        category: category,
        multiplier: multiplier
      }
    )
    (map-set last-distributions recipient current-ts)
    (var-set next-distribution-id (+ next-id u1))
    (print { event: "distribution-made", id: next-id, recipient: recipient, amount: amount })
    (ok next-id)
  )
)
(define-public (get-distribution-count)
  (ok (var-get next-distribution-id))
)
(define-public (verify-eligibility (recipient principal))
  (begin
    (try! (check-registry recipient))
    (call-oracle recipient)
  )
)