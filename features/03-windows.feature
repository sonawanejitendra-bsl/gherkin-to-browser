Feature: Child window
  Scenario: Read policy details in the child and return to its opener
    Given I open "controls.html"
    When I click "Open child" and switch to the new window
    Then the "Status" equals "Issued"
    When I return to the previous window
    Then the "Status" equals "Waiting"
