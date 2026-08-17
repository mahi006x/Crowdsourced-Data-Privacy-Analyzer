document.addEventListener("DOMContentLoaded", () => {
  const flaggedSitesTableBody = document.querySelector("#flagged-sites-table tbody");
  const reportsTableBody = document.querySelector("#reports-table tbody");
  const insightsDiv = document.getElementById("insights");

  // Fetch and display flagged sites
  function loadFlaggedSites() {
    fetch("http://localhost:3000/flagged-sites")
      .then(res => res.json())
      .then(data => {
        flaggedSitesTableBody.innerHTML = "";
        const sites = data.flaggedSites || {};
        for (const [site, info] of Object.entries(sites)) {
          const tr = document.createElement("tr");

          const siteTd = document.createElement("td");
          siteTd.textContent = site;
          tr.appendChild(siteTd);

          const flagsTd = document.createElement("td");
          flagsTd.textContent = info.flags;
          tr.appendChild(flagsTd);

          const blacklistedTd = document.createElement("td");
          blacklistedTd.innerHTML = info.isBlacklisted ? '<span class="badge blacklisted">Yes</span>' : 'No';
          tr.appendChild(blacklistedTd);

          const riskyTd = document.createElement("td");
          riskyTd.innerHTML = info.isRisky ? '<span class="badge risky">Yes</span>' : 'No';
          tr.appendChild(riskyTd);

          const actionsTd = document.createElement("td");

          // Toggle blacklisted
          const toggleBlacklistBtn = document.createElement("button");
          toggleBlacklistBtn.textContent = info.isBlacklisted ? "Unblacklist" : "Blacklist";
          toggleBlacklistBtn.addEventListener("click", () => {
            fetch(`http://localhost:3000/flagged-site/${encodeURIComponent(site)}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ isBlacklisted: !info.isBlacklisted })
            }).then(() => loadFlaggedSites());
          });
          actionsTd.appendChild(toggleBlacklistBtn);

          // Toggle risky
          const toggleRiskyBtn = document.createElement("button");
          toggleRiskyBtn.textContent = info.isRisky ? "Mark Safe" : "Mark Risky";
          toggleRiskyBtn.addEventListener("click", () => {
            fetch(`http://localhost:3000/flagged-site/${encodeURIComponent(site)}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ isRisky: !info.isRisky })
            }).then(() => loadFlaggedSites());
          });
          actionsTd.appendChild(toggleRiskyBtn);

          tr.appendChild(actionsTd);

          flaggedSitesTableBody.appendChild(tr);
        }
      });
  }

  // Fetch and display user reports
  function loadReports() {
    fetch("http://localhost:3000/reports")
      .then(res => res.json())
      .then(data => {
        reportsTableBody.innerHTML = "";
        const reports = data.reports || [];
        reports.forEach(report => {
          const tr = document.createElement("tr");

          const idTd = document.createElement("td");
          idTd.textContent = report.id;
          tr.appendChild(idTd);

          const siteTd = document.createElement("td");
          siteTd.textContent = report.site;
          tr.appendChild(siteTd);

          const reasonTd = document.createElement("td");
          reasonTd.textContent = report.reason;
          tr.appendChild(reasonTd);

          const timestampTd = document.createElement("td");
          timestampTd.textContent = new Date(report.timestamp).toLocaleString();
          tr.appendChild(timestampTd);

          const actionsTd = document.createElement("td");
          const deleteBtn = document.createElement("button");
          deleteBtn.textContent = "Delete";
          deleteBtn.addEventListener("click", () => {
            if (confirm(`Delete report ID ${report.id}?`)) {
              fetch(`http://localhost:3000/report/${report.id}`, {
                method: "DELETE"
              }).then(() => loadReports())
                .then(() => loadFlaggedSites());
            }
          });
          actionsTd.appendChild(deleteBtn);
          tr.appendChild(actionsTd);

          reportsTableBody.appendChild(tr);
        });
      });
  }

  // Fetch and display insights
  function loadInsights() {
    fetch("http://localhost:3000/insights")
      .then(res => res.json())
      .then(data => {
        insightsDiv.innerHTML = "<h3>Top Flagged Sites</h3>";
        const list = document.createElement("ul");
        (data.topFlaggedSites || []).forEach(siteInfo => {
          const li = document.createElement("li");
          li.textContent = `${siteInfo.site} - Flags: ${siteInfo.flags} ${siteInfo.isBlacklisted ? "(Blacklisted)" : ""} ${siteInfo.isRisky ? "(Risky)" : ""}`;
          list.appendChild(li);
        });
        insightsDiv.appendChild(list);
      });
  }

  // Fetch and display all user reviews with alert popup for low average rating and delete option
  function loadReviews() {
    console.log("Loading all user reviews...");
    fetch("http://localhost:3000/all-reviews")
      .then(res => res.json())
      .then(data => {
        console.log("Received reviews data:", data);
        const reviewsData = data.reviews || {};
        const reviewsTableBody = document.querySelector("#reviews-table tbody");
        reviewsTableBody.innerHTML = "";

        for (const [site, reviews] of Object.entries(reviewsData)) {
          // Calculate average rating for the site
          const avgRating = (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(2);
          if (avgRating < 3.00) {
            alert(`Warning: The average rating for site "${site}" is low (${avgRating}). Please review carefully.`);
          }

          reviews.forEach((review, index) => {
            console.log("Rendering review for site:", site, "rating:", review.rating);
            const tr = document.createElement("tr");

            const siteTd = document.createElement("td");
            siteTd.textContent = site;
            tr.appendChild(siteTd);

            const ratingTd = document.createElement("td");
            ratingTd.textContent = review.rating;
            tr.appendChild(ratingTd);

            const reviewTd = document.createElement("td");
            reviewTd.textContent = review.text;
            tr.appendChild(reviewTd);

            const actionsTd = document.createElement("td");
            const deleteBtn = document.createElement("button");
            deleteBtn.textContent = "Delete";
            deleteBtn.addEventListener("click", () => {
              if (confirm(`Delete review for site "${site}"?`)) {
                fetch("http://localhost:3000/review", {
                  method: "DELETE",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ site, index })
                }).then(() => loadReviews());
              }
            });
            actionsTd.appendChild(deleteBtn);
            tr.appendChild(actionsTd);

            reviewsTableBody.appendChild(tr);
          });
        }
      });
  }

  // Initial load
  loadFlaggedSites();
  loadReports();
  loadInsights();
  loadReviews();
});
