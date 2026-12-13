Feature: Policy enquiry
  Background:
    Given I open "summary.html"

  Scenario: Check that the customer policy was issued
    When I save the "Policy number" as "policyNo"
    And I type "QA demo" into "Reference"
    And I choose "West" from "Region"
    And I check "Include expired"
    And I uncheck "Include expired"
    And I click "Policy search"
    Then the "Status" column equals "Issued" in table "Policies"
    And the "Policy number" column contains "10028"
    When I click "Open" on the row where "Policy number" equals "{{policyNo}}"
    Then the "Policy number" equals "{{policyNo}}"
    And the "Status" equals "Issued"
