CREATE TABLE `pay_buyers` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`buyer` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pay_buyers_buyer_unique` ON `pay_buyers` (`buyer`);--> statement-breakpoint
CREATE TABLE `pay_limits` (
	`bucket` text PRIMARY KEY NOT NULL,
	`since` integer NOT NULL,
	`hits` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pay_reviews` (
	`review` text PRIMARY KEY NOT NULL,
	`buyer` text NOT NULL,
	`sku` text NOT NULL,
	`cents` integer NOT NULL,
	`purchase` text NOT NULL,
	`redeem` text NOT NULL,
	`units` integer NOT NULL,
	`reason` text NOT NULL,
	`state` text NOT NULL,
	`created` integer NOT NULL,
	`attempted` integer,
	`granted` integer,
	`receipt` text,
	FOREIGN KEY (`buyer`) REFERENCES `pay_buyers`(`buyer`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pay_reviews_purchase_unique` ON `pay_reviews` (`purchase`);--> statement-breakpoint
CREATE UNIQUE INDEX `pay_reviews_redeem_unique` ON `pay_reviews` (`redeem`);--> statement-breakpoint
CREATE INDEX `review_buyer` ON `pay_reviews` (`buyer`,`created`);